param(
    [string]$Destination = (Join-Path $PSScriptRoot 'checkout')
)

$ErrorActionPreference = 'Stop'
$upstream = 'https://github.com/modrinth/code.git'
$revision = '1734b7d9a1543065c202185cf26c9fb6b98292b6'
$overlay = Join-Path $PSScriptRoot 'source'

if (Test-Path -LiteralPath $Destination) {
    throw "Choose a new folder for the source checkout: $Destination"
}
$checkout = (New-Item -ItemType Directory -Path $Destination).FullName

git -C $checkout init --initial-branch main
if ($LASTEXITCODE) { throw 'git init failed' }
if ($IsWindows) {
    git -C $checkout config core.longpaths true
    if ($LASTEXITCODE) { throw 'Configuring Windows path support failed' }
}
git -C $checkout fetch --depth 1 $upstream $revision
if ($LASTEXITCODE) { throw 'Fetching the pinned Modrinth commit failed' }
git -C $checkout checkout --detach $revision
if ($LASTEXITCODE) { throw 'Checking out the pinned Modrinth commit failed' }

foreach ($file in Get-ChildItem -LiteralPath $overlay -Recurse -File) {
    $relative = [IO.Path]::GetRelativePath($overlay, $file.FullName)
    $target = Join-Path $checkout $relative
    New-Item -ItemType Directory -Force (Split-Path -Parent $target) | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $target -Force
}

$removed = @(
    'apps/app/capabilities/ads.json'
    'apps/app-frontend/src/features/news/news-sidebar.vue'
    'apps/app-frontend/src/features/news/queries.ts'
)
foreach ($relative in $removed) {
    $path = Join-Path $checkout $relative
    if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path }
}

Write-Output "Launcher source: $checkout"
