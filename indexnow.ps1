# Tell Bing and the other IndexNow search engines that pages changed. Run after pushing: .\indexnow.ps1
# Pass page names to send only those, e.g. .\indexnow.ps1 trailer.html
param([string[]]$Pages = @('', 'how-to-play.html', 'trailer.html', 'privacy.html'))
$base = 'https://shiftingkill.github.io/escape-from-tarkraft/'
$key = 'e59496e2111086efc6d6181d9debaae5'
$body = @{ host = 'shiftingkill.github.io'; key = $key; keyLocation = "$base$key.txt"; urlList = @($Pages | ForEach-Object { "$base$_" }) } | ConvertTo-Json
$r = Invoke-WebRequest -Uri 'https://api.indexnow.org/indexnow' -Method Post -ContentType 'application/json; charset=utf-8' -Body $body -UseBasicParsing
"IndexNow answered $($r.StatusCode) for $($Pages.Count) page(s)"
