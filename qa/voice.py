"""Render the offline Mandarin calls on Windows with a local system voice and NumPy.
The generated WAV and timing table are shipped with the app. No TTS engine runs in play.
"""
import base64
import json
from pathlib import Path
import subprocess
import tempfile
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'src/main/resources/static/audio'
RATE = 16000
# The aliases disambiguate written chess terms for the local Mandarin reader.
NAMES = {
    'take': '吃', 'mate': '绝杀', 'horse-cannon': '马后炮', 'cannons': '重炮',
    'rooks': '双车错', 'stable': '卧槽马', 'corner': '挂角马', 'fishing': '钓鱼马',
    'bolt': '铁门栓', 'smother': '闷宫', 'face': '白脸将', 'double': '双将',
}
READINGS = {'重炮': '崇炮', '双车错': '双居错', '白脸将': '白脸匠', '双将': '双姜'}
RENDER = r"""
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$synth = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
$voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices |
    Where-Object DisplayName -eq 'Microsoft Kangkang' | Select-Object -First 1
if (!$voice) { throw 'Install the local Mandarin Kangkang Windows voice to regenerate audio.' }
$synth.Voice = $voice
$method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
$convert = $method.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
foreach ($entry in (Get-Content calls.json -Raw -Encoding UTF8 | ConvertFrom-Json)) {
    $speech = $synth.SynthesizeSsmlToStreamAsync($entry.ssml)
    $stream = $convert.Invoke($null,@($speech)).GetAwaiter().GetResult()
    $reader = [IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
    $out = [IO.File]::Create((Join-Path (Get-Location).Path ($entry.key + '.wav')))
    try { $reader.CopyTo($out) } finally { $out.Dispose(); $reader.Dispose(); $stream.Dispose() }
}
$synth.Dispose()
"""


def script(key, name):
    part = f'<sub alias="{READINGS[name]}">{name}</sub>' if name in READINGS else name
    if key not in ('take', 'mate'):
        part = '绝杀<break time="145ms"/>' + part
    speed = '1.01' if key == 'take' else '0.96'
    return ('<speak xmlns="http://www.w3.org/2001/10/synthesis" version="1.0" xml:lang="zh-CN">'
            f'<prosody pitch="-7%" rate="{speed}">{part}！</prosody></speak>')


def master(path):
    with wave.open(str(path)) as src:
        assert (src.getframerate(), src.getsampwidth(), src.getnchannels()) == (RATE, 2, 1)
        x = np.frombuffer(src.readframes(src.getnframes()), '<i2').astype(float) / 32768
    active = np.flatnonzero(np.abs(x) > .0022)
    x = x[max(0, active[0] - 300):active[-1] + 480]
    # Remove rumble, add presence to consonants and leave headroom for the wood strike.
    f = np.fft.rfftfreq(x.size, 1 / RATE)
    eq = (1 - np.exp(-(f / 75)**4)) * (1 + .36 * np.exp(-((f - 2700) / 1550)**2))
    x = np.fft.irfft(np.fft.rfft(x) * eq, n=x.size)
    energy = np.sqrt(np.convolve(x*x, np.ones(960)/960, mode='same'))
    x = x / np.maximum(.052, energy)**.47
    x = .82 * np.tanh(x * .225 / np.sqrt(np.mean(x*x)))
    # Short, low-level reflections add a sense of space without obscuring the name.
    y = np.pad(x, (0, round(RATE * .18)))
    for ms, gain in [(27, .075), (47, .060), (81, -.041), (118, .029), (153, .016)]:
        first = round(RATE * ms / 1000)
        y[first:first+len(x)] += gain * x
    y[:80] *= np.linspace(0, 1, 80)
    y[-600:] *= np.linspace(1, 0, 600)
    assert .4 < np.max(np.abs(y)) < .99
    return y


def render():
    entries = [{'key': key, 'ssml': script(key, name)} for key, name in NAMES.items()]
    with tempfile.TemporaryDirectory(prefix='yijing-voice-') as tmp:
        folder = Path(tmp)
        (folder / 'calls.json').write_text(json.dumps(entries, ensure_ascii=False), encoding='utf8')
        encoded = base64.b64encode(RENDER.encode('utf-16le')).decode('ascii')
        subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
                       cwd=folder, check=True, creationflags=subprocess.CREATE_NO_WINDOW)
        clips = {key: master(folder / (key + '.wav')) for key in NAMES}
    index = {}
    OUT.mkdir(exist_ok=True)
    with wave.open(str(OUT / 'voice.wav'), 'wb') as dest:
        dest.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        for key, data in clips.items():
            label = ('' if key in ('take', 'mate') else '绝杀') + NAMES[key]
            duration = len(data) / RATE
            assert .28 < duration < (0.8 if key == 'take' else 1.99), (key, duration)
            index[key] = [dest.tell() / RATE, duration, label]
            dest.writeframes((data * 32767).astype('<i2').tobytes())
            dest.writeframes(bytes(2 * 320))
            print(key, label, round(duration, 3), 'seconds, peak', round(np.max(np.abs(data)), 3))
    mapping = ',\n'.join('  ' + json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False)
                         for k, v in index.items())
    (OUT / 'voice.js').write_text('// Generated by qa/voice.py. Start, duration in seconds and spoken text.\n'
                                  'export const calls = {\n' + mapping + '\n}\n', encoding='utf8', newline='\n')


if __name__ == '__main__':
    render()
