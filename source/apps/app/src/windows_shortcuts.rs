use tauri::{Runtime, WebviewWindow};
use webview2_com::AcceleratorKeyPressedEventHandler;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
    COREWEBVIEW2_PHYSICAL_KEY_STATUS,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetKeyState, VIRTUAL_KEY, VK_CONTROL, VK_F, VK_MENU, VK_O, VK_RETURN,
    VK_SHIFT,
};

pub fn register_launcher_accelerators<R: Runtime>(
    window: &WebviewWindow<R>,
) -> tauri::Result<()> {
    let target = window.clone();
    window.with_webview(move |webview| {
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(
            move |_, args| {
                let Some(args) = args else {
                    return Ok(());
                };
                let mut kind = COREWEBVIEW2_KEY_EVENT_KIND::default();
                let mut virtual_key = 0;
                let mut status = COREWEBVIEW2_PHYSICAL_KEY_STATUS::default();
                // WebView2 invokes this handler on the window thread while
                // the key message is current.
                unsafe {
                    args.KeyEventKind(&mut kind)?;
                    if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                        || !is_pressed(VK_CONTROL)
                        || is_pressed(VK_MENU)
                    {
                        return Ok(());
                    }
                    args.VirtualKey(&mut virtual_key)?;
                    let action = match (virtual_key, is_pressed(VK_SHIFT)) {
                        (key, false) if key == u32::from(VK_F.0) => "search",
                        (key, true) if key == u32::from(VK_RETURN.0) => "play",
                        (key, true) if key == u32::from(VK_O.0) => "folder",
                        _ => return Ok(()),
                    };
                    args.PhysicalKeyStatus(&mut status)?;
                    args.SetHandled(true)?;
                    if !status.WasKeyDown.as_bool() {
                        let target = target.clone();
                        tauri::async_runtime::spawn(async move {
                            let script = format!(
                                "window.dispatchEvent(new CustomEvent('vochdemo-shortcut', {{ detail: '{action}' }}))"
                            );
                            if let Err(error) = target.eval(script) {
                                tracing::warn!("Failed to dispatch launcher shortcut: {error}");
                            }
                        });
                    }
                }
                Ok(())
            },
        ));
        let mut token = 0;
        if let Err(error) = unsafe {
            webview.controller().add_AcceleratorKeyPressed(&handler, &mut token)
        } {
            tracing::warn!("Could not register launcher shortcuts: {error}");
        }
    })
}

fn is_pressed(key: VIRTUAL_KEY) -> bool {
    unsafe { GetKeyState(i32::from(key.0)) < 0 }
}
