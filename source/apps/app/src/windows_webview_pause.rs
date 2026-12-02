use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use tauri::{Runtime, WebviewWindow, WindowEvent};
use webview2_com::{
    Microsoft::Web::WebView2::Win32::ICoreWebView2_3,
    TrySuspendCompletedHandler,
};
use windows::{
    Win32::{Foundation::HWND, UI::WindowsAndMessaging::IsIconic},
    core::Interface,
};

pub fn pause_minimized_webview<R: Runtime>(
    window: &WebviewWindow<R>,
) -> tauri::Result<()> {
    let hwnd = window.hwnd()?.0 as usize;
    let target = window.clone();
    let paused = Arc::new(AtomicBool::new(false));
    window.on_window_event(move |event| {
        if !matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(_)) {
            return;
        }
        let is_minimized =
            move || unsafe { IsIconic(HWND(hwnd as *mut _)).as_bool() };
        if is_minimized() == paused.load(Ordering::Relaxed) {
            return;
        }

        let paused = paused.clone();
        if let Err(error) = target.with_webview(move |webview| {
            let minimized = is_minimized();
            if minimized == paused.load(Ordering::Relaxed) {
                return;
            }

            let controller = webview.controller();
            // This callback runs on the WebView2 controller's UI thread.
            if let Err(error) = unsafe { controller.SetIsVisible(!minimized) } {
                tracing::warn!(%error, "Could not change launcher webview visibility");
                return;
            }
            paused.store(minimized, Ordering::Relaxed);

            if !minimized {
                tracing::info!("Launcher webview visible");
                return;
            }

            let suspend = unsafe {
                controller
                    .CoreWebView2()
                    .and_then(|view| view.cast::<ICoreWebView2_3>())
                    .and_then(|view| {
                        let completed = TrySuspendCompletedHandler::create(Box::new(
                            |result, suspended| {
                                tracing::info!(suspended, "Launcher webview suspension finished");
                                result
                            },
                        ));
                        view.TrySuspend(&completed)
                    })
            };
            if let Err(error) = suspend {
                tracing::debug!(%error, "Could not suspend hidden launcher webview");
            }
        }) {
            tracing::debug!(%error, "Could not access launcher webview");
        }
    });
    Ok(())
}
