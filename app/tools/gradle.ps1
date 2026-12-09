$env:ANDROID_HOME = 'D:\Android\Sdk'
$env:GRADLE_USER_HOME = 'D:\Android\gradle'
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-17.0.21.9-hotspot'
$env:NODE_ENV = 'production'
$abis = if ($args[0]) { $args[0] } else { 'armeabi-v7a,arm64-v8a,x86_64' }
cmd /c "cd /d D:\n\app\android && D:\n\app\android\gradlew.bat -p D:\n\app\android bundleRelease assembleRelease -PreactNativeArchitectures=$abis --console=plain > D:\Android\build\navbat-gradle.log 2>&1"
Write-Output "gradle exit: $LASTEXITCODE"
Select-String -Path D:\Android\build\navbat-gradle.log -Pattern 'BUILD (SUCCESSFUL|FAILED)|What went wrong' -Context 0,4 | Select-Object -Last 3
Get-ChildItem -Recurse "D:\n\app\android\app\build\outputs" -Include *.aab, *.apk -ErrorAction SilentlyContinue | ForEach-Object { '{0}  {1:N1} MB' -f $_.FullName, ($_.Length / 1MB) }
