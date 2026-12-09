# Copy the app sources (no node_modules / android / keys) into the git repo: navbat-bot\app
$dst = "C:\Users\qqwer\Desktop\Проекты\navbat-bot\app"
robocopy "D:\n\app" $dst /MIR /XD node_modules android ios .expo dist /XF google-services.json *.jks /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
Write-Output "copied to $dst"
