"""Render 松间对弈 and the board's original one-shots. No samples or network access.
Run from the repository with Python 3, NumPy and FFmpeg (libmp3lame).
"""
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'src/main/resources/static/audio'
OUT.mkdir(exist_ok=True)
RATE = 44100
BEAT = 60 / 64
TAU = 2 * math.pi
FFMPEG = os.environ.get('FFMPEG_PATH', 'ffmpeg')
rng = np.random.default_rng(46028)


def times(length):
    return np.arange(round(length * RATE)) / RATE


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def noise(t, low, high):
    f = np.fft.rfftfreq(len(t), 1 / RATE)
    # Rounded band edges avoid ringing on short impacts.
    shape = (1 - np.exp(-(f / low)**4)) * np.exp(-(f / high)**4)
    a = np.fft.irfft(np.fft.rfft(rng.normal(size=len(t))) * shape, n=len(t))
    return a / np.std(a)


def taper(t, attack=.002, release=.06):
    return np.minimum(1, t / attack) * np.minimum(1, (t[-1] - t) / release)


def mix(buf, when, sound, level=1, pan=0):
    start = round(when * RATE)
    end = min(len(buf), start + len(sound))
    fragment = sound[max(0, -start):end-start] * level
    if buf.ndim == 2:
        theta = (1+pan) * math.pi / 4
        fragment = fragment[:, None] * [math.cos(theta), math.sin(theta)]
    buf[max(0, start):end] += fragment


def pluck(note, length, bend=0, soft=False):
    # Damped, slightly dispersive strings with a moving pitch and a short bridge transient.
    t = times(length)
    f = hz(note)
    touch = rng.uniform(.16, .23) if soft else rng.uniform(.09, .165)
    frequency = f * (1 + .0031*np.exp(-t/.048))
    if bend:
        progress = np.clip((t-.09)*3.2, 0, 1)
        frequency *= 2 ** (bend * np.sin(progress*math.pi/2)**2 / 12)
    frequency += .0019*f*np.sin(TAU*4.7*t) * np.clip(t-.24, 0, 1)
    phase = np.cumsum(frequency) * TAU / RATE
    sound = np.zeros_like(t)
    for k in range(1, 16):
        partial = f * k
        if partial > 13000:
            break
        amplitude = math.sin(math.pi*touch*k) / (k**1.28)
        body = 1 + .42*math.exp(-((partial-510)/185)**2) + .2*math.exp(-((partial-1190)/325)**2)
        decay = (.77 if soft else 1.13) * (265/f)**.2 / (1+.27*(k-1))
        sound += amplitude * body * np.sin(phase*k*(1+.000034*k*k)+.19*k) * np.exp(-t/decay)
    sound += .044*noise(t, 830, 5200)*np.exp(-t/.012)
    return sound * taper(t, .0023, min(.42, length*.3))


def flute(note, length, grace=0):
    t = times(length)
    pitch = hz(note)
    # A short initial scoop, fingered grace, delayed vibrato and breath in the release.
    cents = -22*np.exp(-t/.045) + grace*100*np.exp(-(t/.064)**3)
    cents += 13*np.sin(TAU*(4.77*t+.093*np.sin(5*t))) * np.clip((t-.20)/.36, 0, 1)
    cents -= 15*np.exp(-(length-t)/.066)
    a = np.cumsum(pitch*2**(cents/1200)) * TAU/RATE
    air = noise(t, 700, 4600)
    envelope = np.interp(t/length, [0,.21,.54,.84,1], [.77,1,.94,.84,.46])
    envelope *= taper(t,min(length*.23,.114),min(.17,length*.25))
    envelope *= 1+.028*np.sin(31*t)+.014*np.sin(37*t+1.1)
    tone = np.sin(a)+.24*np.sin(2*a+.36)+.116*np.sin(3*a+.9)+.034*np.sin(4*a+1.7)
    return envelope*(tone + (.042+.19*np.exp(-t/.08))*air)


def bowed(note, length):
    t = times(length)
    a = TAU*hz(note)*t
    tone = sum(np.sin(a*x + .11*np.sin(t*5*x)+i) for i,x in enumerate([.9975,1.0002,1.0034]))
    tone += .32*np.sin(2*a+.24*np.sin(6*t))+.11*np.sin(3*a)
    return tone*.37*taper(t, .9, 1.48)*(1+.09*np.sin(4.1*t))


def bell(note, length, bronze=False):
    t = times(length)
    ratios = [1,1.014,1.53,2.32,2.97,4.18,5.41] if bronze else [1,2.004,2.76,4.12,5.35,6.42,8.5]
    levels = [1,.39,.26,.33,.18,.13,.09]
    return taper(t,.003,.12)*sum(v*np.sin(TAU*hz(note)*r*t+.25*i) *
            np.exp(-t*(1.65+.8*i)) for i,(r,v) in enumerate(zip(ratios,levels)))


def room(track, seconds, seed):
    # Independent early reflections and a diffuse, progressively darker stereo tail.
    local = np.random.default_rng(seed)
    t = times(seconds)
    white = local.normal(size=len(t))
    impulse = np.convolve(white,[.05,.13,.24,.29,.19,.10],mode='same')
    impulse *= (1-np.exp(-t/.062)) * np.exp(-7.1*t/seconds)
    impulse[:round(.024*RATE)]=0
    impulse /= np.linalg.norm(impulse)
    for delay,amp in [(.035,.34),(.052,-.23),(.093,.21),(.133,.18),(.19,-.13)]:
        impulse[round((delay+local.uniform(-.005,.006))*RATE)] += amp
    block = 1 << (len(impulse)-1).bit_length()
    kernel = np.fft.rfft(impulse,block*2)
    wet = np.zeros(len(track)+block*2)
    for i in range(0,len(track),block):
        wet[i:i+block*2] += np.fft.irfft(np.fft.rfft(track[i:i+block],block*2)*kernel)
    return wet[:len(track)]


# 32 measures, 4/4. Each row is a four-measure phrase in D gong / B yu:
# beat, MIDI pitch, length in beats and optional slide or initial grace interval.
PHRASES = [
    [(0,62,2.4),(1.5,69,1.6),(2.75,71,1),(3.5,69,2),(5,64,1.5,2),(6.5,62,2),
     (8.25,57,1.8),(9.25,62,1.3),(10,64,1.7),(11.5,69,2.7),(13.5,66,2.3)],
    [(0,66,1.5,-2),(1.5,69,.78),(2.25,71,1.94),(4.5,74,2.64,-2),(7.5,71,.55),
     (8,69,1.32),(9.5,66,.62),(10.25,64,2.25,2),(13.25,62,2.14)],
    [(.5,57,2.54),(3.25,62,.76),(4,66,1.6,-2),(5.5,64,1.35),(7,62,.76),(8,59,2.9,-2),
     (11.25,62,.52),(12,64,2.66),(15.25,66,.62)],
    [(0,69,2.17,-3),(2.5,66,.82),(3.25,69,1.18),(4.75,71,1.72),(6.5,74,2.13),
     (9,71,.86),(10,69,1.24),(11.5,64,1.65),(13.5,66,1.75,-2)],
    [(.25,71,1.6),(1,74,2.1),(2.5,76,1.8),(3.25,74,2.1),(5.5,69,2.3,2),
     (7.75,66,1.12),(8.25,64,1.6),(9.5,62,1.7),(11,59,1.9),(12.75,62,2.67)],
    [(0,66,2.3,-2),(2.75,71,1.12),(4,69,1.6),(5.75,74,1.07,-3),(7.25,76,1.86),
     (9.5,74,1.68),(11.5,71,.72),(12.25,69,2.58,-2)],
    [(.25,62,1.45),(2,69,1),(3.25,71,.7),(4,69,1.78),(6,64,1.3,2),
     (7.5,62,1.53),(9.25,64,.73),(10,66,2.57,-2),(13,62,1.92)],
    [(.25,57,1.9),(1.5,62,1.55),(2.75,66,1.35),(4.5,64,2.3),(6,59,1.6),
     (7.5,57,2.24),(9,54,2.4),(10.75,57,1.7),(12.5,62,3.3)]
]
HARMONY = [
    (38,45,54),(47,54,62),(42,49,57),(45,52,59),
    (47,54,62),(38,45,54),(45,52,61),(38,45,54),
    (38,45,54),(42,49,57),(47,54,62),(40,47,54),
    (45,52,59),(47,54,62),(38,45,54),(42,49,57),
    (47,54,62),(45,52,59),(40,47,54),(38,45,54),
    (42,49,57),(38,45,54),(47,54,62),(45,52,59),
    (38,45,54),(47,54,62),(40,47,54),(38,45,54),
    (47,54,62),(45,52,59),(42,49,57),(38,45,54)
]


def music():
    global rng
    rng = np.random.default_rng(28190)
    loop = round(128*BEAT*RATE)
    buf = np.zeros((loop+8*RATE,2))
    for bar,chord in enumerate(HARMONY):
        start = bar*4
        # Leave space between the two soloists. The bass answers off the beat.
        pulses = [[0,1.75,3.25],[0,2.5],[0,.75,2.25,3.5],[0,1.5,2.25]][bar%4]
        if bar in (3,7,15,23,27,31):
            pulses=[0,1.5]
        for i,beat in enumerate(pulses):
            note = chord[[0,1,2,1][i]]
            mix(buf,(start+beat)*BEAT+.03+rng.uniform(-.021,.024),
                pluck(note,3.34 if i==0 else 1.96,soft=True),
                (.185 if i==0 else .112)*rng.uniform(.84,1.08),-.21 if i==0 else .36)
        if bar%2==0:
            for j in (0,1):
                mix(buf,start*BEAT+.04*j,bowed(chord[j]+12,8.2),.032 if bar<4 else .046,(-.48,.48)[j])
    for section,notes in enumerate(PHRASES):
        for event in notes:
            beat,note,dur=event[:3]
            bend=event[3] if len(event)>3 else 0
            when=(section*16+beat)*BEAT+.072+rng.uniform(-.017,.017)
            if section in (0,4,7):
                mix(buf,when,pluck(note,dur*BEAT+.51,bend),.342*rng.uniform(.87,1.06),-.24)
            else:
                mix(buf,when,flute(note,dur*BEAT,bend),.142*rng.uniform(.91,1.03),.12)
    # Rolled zither answers at the ends of phrases, then quiet upper harmonics.
    for beat,notes in [(7.35,[54,57,62,69]),(14.88,[45,52,57,64,69]),(23.2,[59,66,71]),
                       (30.89,[54,57,62,66]),(42.4,[50,54,59]),(47.27,[52,54,59,64]),
                       (56.35,[50,54,57,62,66]),(63.22,[54,59,66,71]),(79.28,[50,57,62]),
                       (89.0,[59,62,66,71]),(94.88,[52,57,64]),(105.4,[47,54,59,64]),
                       (111.05,[45,50,57,62]),(119.0,[52,57,64,69])]:
        for j,note in enumerate(notes):
            mix(buf,beat*BEAT+.069*j+rng.uniform(0,.019),pluck(note,2.18),.083+j*.01,.47-.12*j)
    for beat,note in [(3.58,81),(16,78),(36.65,74),(54.8,83),(71.5,78),(81.8,81),(101.5,74),(124.52,81)]:
        mix(buf,beat*BEAT,bell(note,3.75),.033,-.48)
    for ch in range(2):
        buf[:,ch] += .21*room(buf[:,ch],3.55,570+ch)
    buf[:8*RATE] += buf[loop:]
    buf=buf[:loop]
    # The final ringing notes wrap into bar 1, with near-silence at the splice.
    buf *= .104/np.sqrt(np.mean(buf**2))
    buf = .88*np.tanh(buf/.88)
    buf[:400] *= np.linspace(0,1,400)[:,None]
    buf[-400:] *= np.linspace(1,0,400)[:,None]
    subprocess.run([FFMPEG,'-v','error','-y','-f','f32le','-ar',str(RATE),'-ac','2','-i','pipe:0',
                    '-codec:a','libmp3lame','-b:a','160k','-metadata','title=松间对弈',
                    '-metadata','artist=弈境','-write_xing','1',str(OUT/'pines.mp3')],
                   input=buf.astype('<f4').tobytes(),check=True)
    print('Music',len(buf)/RATE,'s, peak',round(np.max(np.abs(buf)),4))


def knock(pitch):
    # Coupled board and wooden disc modes. The high click dies before the board does.
    t=times(.26)
    body=np.zeros_like(t)
    for freq,amp,decay in [(168,.53,.051),(310,.58,.029),(536,.86,.022),(744,.62,.021),
                           (1150,.94,.014),(1830,.8,.010),(2670,.42,.008),(4250,.16,.004)]:
        body+=amp*np.sin(TAU*freq*pitch*(t+.00027*(1-np.exp(-t/.004)))+rng.uniform(-.8,.8))*np.exp(-t/decay)
    body+=noise(t,750,7500)*(.69*np.exp(-t/.0037)+.05*np.exp(-t/.021))
    body+=np.roll(body,round(.0127*RATE))*.165
    body+=np.roll(body,round(.0263*RATE))*.085
    return np.tanh(body*.49)*taper(t,.00055,.055)


def drum(f, length):
    t=times(length)
    phase=TAU*f*(t+.032*(1-np.exp(-t/.023)))
    body=np.sin(phase)+.37*np.sin(phase*1.565)*np.exp(-t/.12)+.21*np.sin(phase*2.22)
    return (body*np.exp(-t/.21)+.36*noise(t,240,1850)*np.exp(-t/.014))*taper(t,.001,.16)


def sweep(seconds):
    t=times(seconds)
    u=t/seconds
    return (noise(t,190,1460)*.54+noise(t,1480,6650)*.17) * (np.sin(math.pi*u)**2.7)


def effects():
    global rng
    rng=np.random.default_rng(83437)
    clips={}
    for i,pitch in enumerate([1.,.929,1.072]):
        clips['tap'+str(i)]=knock(pitch)

    # 140 ms of air lead into the attack, aligned to the split in effects.css.
    take=np.zeros_like(times(.88))
    mix(take,0,sweep(.224),.27)
    mix(take,.14,knock(.864),1.04)
    mix(take,.142,drum(102,.68),.68)
    for i,offset in enumerate([.168,.184,.23,.27,.335,.421]):
        mix(take,offset,knock(1.32+.085*i),.44/(1+i*.5))
    mix(take,.216,bell(81,.62),.116)
    mix(take,.264,bell(86,.59),.064)
    clips['take']=take

    # Scene accents are independently scheduled, e.g. hoofbeats before the cannon.
    clips['swish']=sweep(.31)
    clips['hoof']=np.zeros_like(times(.42))
    mix(clips['hoof'],0,knock(.54),.89)
    mix(clips['hoof'],.087,knock(.79),.66)
    clips['boom']=drum(74,.89)+.22*bell(41,.89,True)
    clips['seal']=.6*drum(119,.68)+.36*bell(62,.68,True)
    mix(clips['seal'],0,knock(.76),.9)
    clips['blade']=.16*bell(76,.68)+.112*bell(83,.68)
    mix(clips['blade'],0,sweep(.194),.22)
    clips['check']=np.zeros_like(times(.61))
    mix(clips['check'],0,pluck(59,.54),.55)
    mix(clips['check'],.085,bell(71,.51),.245)
    for name,length,notes in [
        ('offer',1.36,[(.01,66,.54),(.257,71,.42)]),
        ('draw',2.14,[(.08,57,.46),(.216,64,.38),(.347,69,.32),(.74,74,.4)]),
        ('stalemate',1.81,[(.057,62,.42),(.303,57,.51),(.58,50,.65)]),
        ('mate',2.36,[(.015,38,.51),(.098,45,.4),(.165,50,.57),(.242,57,.48),(.335,62,.39)])]:
        clip=np.zeros_like(times(length))
        for when,note,amp in notes:
            mix(clip,when,pluck(note,length-when),amp)
        if name=='mate':
            mix(clip,.013,drum(86,1.36),.37)
            mix(clip,.29,bell(50,2.05,True),.258)
            mix(clip,.44,bell(74,1.74),.083)
        elif name=='draw':
            mix(clip,.894,bell(81,1.2),.06)
        elif name=='stalemate':
            mix(clip,.58,drum(87,1.16),.255)
        else:
            mix(clip,.295,bell(78,1),.054)
        clips[name]=clip+.142*room(clip,.87,62)

    # A PCM atlas needs one request and one decode, with no encoder padding on attacks.
    cursor=0
    index={}
    with wave.open(str(OUT/'cues.wav'),'wb') as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(RATE)
        for name,data in clips.items():
            data*=taper(times(len(data)/RATE),.0003,.032)
            data=.86*np.tanh(1.48*data/np.max(np.abs(data)))
            index[name]=[round(cursor/RATE,6),round(len(data)/RATE,6)]
            writer.writeframes((data*32767).astype('<i2').tobytes())
            writer.writeframes(bytes(2*441))
            cursor+=len(data)+441
            print(name, index[name], 'RMS dB',round(10*np.log10(np.mean(data**2)),1))
    (OUT/'cues.js').write_text('// Generated by qa/soundtrack.py. Offset and duration in seconds.\n'+
            'export const cues = '+json.dumps(index,indent=2)+'\n',encoding='utf8',newline='\n')


if __name__ == '__main__':
    if '--effects-only' not in sys.argv:
        music()
    effects()
