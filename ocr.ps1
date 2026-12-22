# Text on screen via the OCR built into Windows. parachute.mjs starts this once (Windows PowerShell) and sends one base64 PNG
# per line; each line is answered with one JSON line. No double quotes in this file: it is passed as -Command.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Op($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(); $t.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $bytes = [Convert]::FromBase64String($line)
    $mem = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    $w = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForWrite($mem)
    $w.Write($bytes, 0, $bytes.Length); $w.Flush()
    $mem.Seek(0)
    $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($mem)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $r = Wait-Op ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $text = @($r.Lines | ForEach-Object { $_.Text }) -join [string][char]10
    [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ t = $text }))
    $mem.Dispose()
  } catch { [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ e = $_.Exception.Message })) }
}
