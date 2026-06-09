Add-Type -AssemblyName System.Drawing

$srcPath = "C:\Users\ayada\.gemini\antigravity-ide\brain\79ad007e-8046-424f-af48-951b1470a695\extension_icon_1780966150223.png"
$outDir  = "c:\Users\ayada\Documents\ChatGPTBulk\icons"

$src = [System.Drawing.Image]::FromFile($srcPath)

foreach ($size in @(16, 48, 128)) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size)
    $g   = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode     = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.DrawImage($src, 0, 0, $size, $size)
    $outFile = Join-Path $outDir "icon$size.png"
    $bmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
    Write-Host "Created icon${size}.png"
}

$src.Dispose()
Write-Host "Done!"
