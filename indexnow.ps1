# Tell Bing and the other IndexNow search engines that pages changed. Run after pushing: .\indexnow.ps1
# Pass page names to send only those, e.g. .\indexnow.ps1 trailer.html
# -All sends every URL in sitemap.xml (the wiki included).
param([string[]]$Pages = @('', 'how-to-play.html', 'trailer.html', 'privacy.html'), [switch]$All)
$base = 'https://tarkraft.net/'
if ($All) { $Pages = ([xml](Get-Content -Raw (Join-Path $PSScriptRoot 'sitemap.xml'))).urlset.url | ForEach-Object { $_.loc.Substring($base.Length) } }
$key = 'e59496e2111086efc6d6181d9debaae5'
$body = @{ host = 'tarkraft.net'; key = $key; keyLocation = "$base$key.txt"; urlList = @($Pages | ForEach-Object { "$base$_" }) } | ConvertTo-Json
$r = Invoke-WebRequest -Uri 'https://api.indexnow.org/indexnow' -Method Post -ContentType 'application/json; charset=utf-8' -Body $body -UseBasicParsing
"IndexNow answered $($r.StatusCode) for $($Pages.Count) page(s)"
