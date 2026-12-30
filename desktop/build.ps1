<#
.SYNOPSIS
  Package the static site in a windowed, standalone Windows x64 executable.
.EXAMPLE
  .\desktop\build.ps1 -Site . -Out .\dist\Snipdew.exe -Version 1.1.2 -Verify
.EXAMPLE
  .\desktop\build.ps1 -Site .\site -Out .\dist\Snipdew.exe -SdkPackage D:\offline\microsoft.web.webview2.1.0.4402.50.nupkg
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string] $Site,
    [Parameter(Mandatory = $true)][string] $Out,
    [ValidatePattern('^\d{1,5}\.\d{1,5}\.\d{1,5}$')][string] $Version = '1.1.2',
    [string] $Icon,
    [string] $SdkPackage,
    [switch] $Verify
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$sdkVersion = '1.0.4402.50'
$sdkSha256 = 'CE932A5FC2E49A050839434EEC3D31F8FF0B7CB8E2FFCC79CB541B256F4B1F2B'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path -LiteralPath $csc -PathType Leaf)) {
    throw 'Use Windows x64 with .NET Framework 4.8.'
}
$siteDir = (Resolve-Path -LiteralPath $Site).ProviderPath
if (!$Icon) { $Icon = Join-Path $siteDir 'icons\icon-512.png' }
$iconFile = (Resolve-Path -LiteralPath $Icon).ProviderPath
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
if ([IO.Path]::GetExtension($output) -ine '.exe' -or [IO.Directory]::Exists($output)) {
    throw 'Pass an executable filename using -Out, for example dist\Snipdew.exe.'
}

$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$token = 'snipdew-' + [Guid]::NewGuid().ToString('N')
$scratch = [IO.Directory]::CreateDirectory((Join-Path $tempRoot $token)).FullName
$buildFailed = $false
try {
    if ($SdkPackage) {
        $package = (Resolve-Path -LiteralPath $SdkPackage).ProviderPath
    } else {
        $package = Join-Path $scratch 'webview2.nupkg'
        $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdkVersion/microsoft.web.webview2.$sdkVersion.nupkg"
        Write-Host "Downloading Microsoft.Web.WebView2 $sdkVersion from NuGet"
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $package -TimeoutSec 180
    }
    if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne $sdkSha256) {
        throw "Unexpected WebView2 SDK checksum. Use the original Microsoft.Web.WebView2 $sdkVersion package."
    }
    Push-Location -LiteralPath $scratch
    try {
        $flags = @('/nologo', '/optimize+', '/platform:x64', '/codepage:65001', '/utf8output', '/warnaserror+')
        & $csc @flags /target:exe /out:Pack.exe /reference:System.Drawing.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll (Join-Path $PSScriptRoot 'Pack.cs')
        if ($LASTEXITCODE) { throw 'Cannot compile the asset packager.' }
        & (Join-Path $scratch 'Pack.exe') $siteDir $iconFile $package $Version
        if ($LASTEXITCODE) { throw 'Cannot package app assets.' }
        $manifest = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'app.manifest'))
        [IO.File]::WriteAllText((Join-Path $scratch 'app.manifest'), $manifest.Replace('1.0.0.0', "$Version.0"))

        $compilerArgs = @(
            '/target:winexe', '/out:Snipdew.exe', '/win32icon:Snipdew.ico',
            '/win32manifest:app.manifest',
            '/reference:System.Drawing.dll', '/reference:System.Windows.Forms.dll',
            '/reference:System.IO.Compression.dll',
            '/reference:Microsoft.Web.WebView2.Core.dll',
            '/reference:Microsoft.Web.WebView2.WinForms.dll',
            '/resource:Bundle.zip,Snipdew.Bundle', '/resource:Snipdew.ico,Snipdew.Icon', '/resource:Splash.png,Snipdew.Splash',
            'Version.cs',
            (Join-Path $PSScriptRoot 'Program.cs'),
            (Join-Path $PSScriptRoot 'Window.cs'),
            (Join-Path $PSScriptRoot 'BrowserPolicy.cs')
        )
        & $csc @flags @compilerArgs
        if ($LASTEXITCODE) { throw 'Cannot compile Snipdew.' }
        if ($Verify) {
            $check = [IO.Directory]::CreateDirectory((Join-Path $scratch 'check')).FullName
            $checks = @($compilerArgs | Where-Object { $_ -ne '/out:Snipdew.exe' })
            & $csc @flags /out:check\Verify.exe /main:Snipdew.Smoke @checks (Join-Path $PSScriptRoot 'Smoke.cs')
            if ($LASTEXITCODE) { throw 'Cannot compile the desktop checks.' }
            $probe = Start-Process -FilePath (Join-Path $check 'Verify.exe') -WorkingDirectory $check -WindowStyle Hidden -PassThru
            if (!$probe.WaitForExit(120000)) { throw 'Desktop checks timed out.' }
            $report = Join-Path $check 'verify.log'
            if (Test-Path -LiteralPath $report) { Get-Content -LiteralPath $report -Encoding UTF8 | Write-Host }
            if ($probe.ExitCode) { throw "Desktop checks failed (code $($probe.ExitCode))." }
        }
        [void] [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($output))
        [IO.File]::Copy((Join-Path $scratch 'Snipdew.exe'), $output, $true)
    } finally {
        Pop-Location
    }
    $result = Get-FileHash -LiteralPath $output -Algorithm SHA256
    Write-Host "Built $output"
    Write-Host "SHA256 $($result.Hash)"
} catch {
    $buildFailed = $true
    throw
} finally {
    # Only remove this invocation's newly created temporary directory.
    $dir = Get-Item -LiteralPath $scratch -Force
    if ($dir.Name -ceq $token -and $dir.Parent.FullName -ieq $tempRoot.TrimEnd('\') -and
        !($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        # WebView2 can keep the temporary test profile open briefly after the form closes.
        for ($attempt = 1; $attempt -le 40; $attempt++) {
            try {
                Remove-Item -LiteralPath $dir.FullName -Recurse -Force
                break
            } catch {
                if (!(Test-Path -LiteralPath $dir.FullName)) { break }
                if ($attempt -eq 40) {
                    if (!$buildFailed) { throw }
                    Write-Warning "A temporary file is still in use in $scratch"
                    break
                }
                Start-Sleep -Milliseconds 250
            }
        }
    }
}
