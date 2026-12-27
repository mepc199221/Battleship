# Narración con voces de Windows (SAPI, System.Speech): un WAV por frase, sin conexión a Internet.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File voces.ps1 -Entrada frases.json -Salida carpeta [-Voz "Microsoft Helena Desktop"] [-Listar]
param(
  [string]$Entrada,
  [string]$Salida,
  [string]$Voz = 'Microsoft Helena Desktop',
  [switch]$Listar
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
if ($Listar) {
  $s.GetInstalledVoices() | ForEach-Object { '{0} ({1})' -f $_.VoiceInfo.Name, $_.VoiceInfo.Culture }
  exit 0
}
$s.SelectVoice($Voz)
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(44100, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$frases = Get-Content -Raw -Encoding UTF8 $Entrada | ConvertFrom-Json
New-Item -ItemType Directory -Force $Salida | Out-Null
foreach ($f in $frases) {
  $ruta = Join-Path (Resolve-Path $Salida) ($f.id + '.wav')
  $s.Rate = [int]$f.rate
  $s.Volume = 100
  $s.SetOutputToWaveFile($ruta, $fmt)
  $s.Speak([string]$f.voz)
  $s.SetOutputToNull()
  Write-Output ('{0}.wav' -f $f.id)
}
$s.Dispose()
