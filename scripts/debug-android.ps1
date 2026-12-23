param(
  [string]$JavaHome = $env:JAVA_HOME,
  [string]$SdkRoot = $env:ANDROID_HOME,
  [string]$ToolsDir = '',
  [string]$PlatformDir = ''
)
$ErrorActionPreference = 'Stop'
$base = Split-Path -Parent $PSScriptRoot
if (!$ToolsDir) { $ToolsDir = Join-Path $SdkRoot 'build-tools\35.0.0' }
if (!$PlatformDir) { $PlatformDir = Join-Path $SdkRoot 'platforms\android-35' }
$jar = Join-Path $PlatformDir 'android.jar'
$bin = Join-Path $JavaHome 'bin'
$env:JAVA_HOME=$JavaHome
$env:Path=$bin+';'+$env:Path
$main = Join-Path $base 'android\app\src\main'
$stage=Join-Path $base ('build\android-'+[guid]::NewGuid().ToString('N'))
$null=New-Item -ItemType Directory -Path $stage
$null=New-Item -ItemType Directory -Path (Join-Path $stage 'classes')
$null=New-Item -ItemType Directory -Path (Join-Path $stage 'dex')
function Invoke-KotoriwaBuildStep([string]$program,[string[]]$arguments) {
  & $program @arguments
  if ($LASTEXITCODE -ne 0) { throw "Android build step failed ($program)" }
}
$tool = Join-Path $ToolsDir 'aapt2.exe'
$java = Join-Path $bin 'java.exe'
$src=Join-Path $main 'java\app\kotoriwa\preview\MainActivity.java'
$debugKey=Join-Path $stage 'local-preview.p12'
$output=Join-Path $base 'build\Kotoriwa-debug.apk'
Push-Location -LiteralPath $stage
try {
  $path=Join-Path $main 'AndroidManifest.connected.xml'
  if (!(Test-Path -LiteralPath $path)) { $path=Join-Path $main 'AndroidManifest.xml' }
  $xml=Get-Content -LiteralPath $path -Raw -Encoding utf8
  $html = Get-Content -LiteralPath (Join-Path $main 'assets\client.html') -Raw -Encoding utf8
  $variant = if ($html.Contains('<meta name="kotoriwa-study-preview"')) { 'qa' }
             elseif ($html.Contains('<meta name="kotoriwa-cloud"')) { 'connected' }
             else { 'offline' }
  if (($variant -eq 'offline') -eq $xml.Contains('android.permission.INTERNET')) {
    throw 'The selected manifest does not match the bundled client.'
  }
  $header = '<manifest package="app.kotoriwa.preview.' + $variant + '" android:versionName="1.0" android:versionCode="3" xmlns:'
  $xml.Replace('<manifest xmlns:', $header).Replace('<application android:', '<uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/><application android:debuggable="true" android:') | Set-Content -LiteralPath 'AndroidManifest.xml' -Encoding utf8
  Copy-Item -LiteralPath (Join-Path $main 'res') -Destination (Join-Path $stage 'res') -Recurse
  $suffix = @{qa='QA';connected='Test';offline='Demo'}[$variant]
  foreach ($localized in (Get-ChildItem -LiteralPath (Join-Path $stage 'res') -Recurse -Filter 'app_name.xml')) {
    $label = Get-Content -LiteralPath $localized.FullName -Raw -Encoding utf8
    $label.Replace('</string>', " · $suffix</string>") | Set-Content -LiteralPath $localized.FullName -Encoding utf8
  }
  Invoke-KotoriwaBuildStep $tool @('compile','--dir',(Join-Path $stage 'res'),'-o','resources.zip')
  Invoke-KotoriwaBuildStep $tool @('link','-I',$jar,'--manifest','AndroidManifest.xml','-A',(Join-Path $main 'assets'),'-o','unsigned.apk','resources.zip')
  Invoke-KotoriwaBuildStep (Join-Path $bin 'javac.exe') @('-J-Duser.language=en','-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-bootclasspath',($jar+';'+(Join-Path $ToolsDir 'core-lambda-stubs.jar')),'-d','classes',$src)
  $classes=@(Get-ChildItem -LiteralPath 'classes' -Recurse -File -Filter '*.class' | ForEach-Object { $_.FullName })
  Invoke-KotoriwaBuildStep $java (@('-cp',(Join-Path $ToolsDir 'lib\d8.jar'),'com.android.tools.r8.D8','--lib',$jar,'--min-api','26','--output','dex')+$classes)
  Invoke-KotoriwaBuildStep (Join-Path $bin 'jar.exe') @('uf','unsigned.apk','-C','dex','classes.dex')
  Invoke-KotoriwaBuildStep (Join-Path $ToolsDir 'zipalign.exe') @('-f','-p','4','unsigned.apk','aligned.apk')
  $sign = Join-Path $ToolsDir 'lib\apksigner.jar'
  $env:KW_TEMP_PASS=[Guid]::NewGuid().ToString('N')
  Invoke-KotoriwaBuildStep (Join-Path $bin 'keytool.exe') @('-genkeypair','-alias','debug','-keystore',$debugKey,'-storetype','PKCS12','-storepass:env','KW_TEMP_PASS','-dname','CN=Kotoriwa Local Preview','-keyalg','RSA','-keysize','2048','-validity','3650')
  Invoke-KotoriwaBuildStep $java @('-jar',$sign,'sign','--ks',$debugKey,'--ks-pass','env:KW_TEMP_PASS','--out',$output,'aligned.apk')
  Invoke-KotoriwaBuildStep $java @('-jar',$sign,'verify','--verbose',$output)
  Invoke-KotoriwaBuildStep (Join-Path $ToolsDir 'zipalign.exe') @('-c','4',$output)
  Write-Output 'Signed local debug APK with a disposable preview key.'
} finally {
  $env:KW_TEMP_PASS=$null
  if(Test-Path -LiteralPath $debugKey){Remove-Item -LiteralPath $debugKey -Force}
  Pop-Location
}
