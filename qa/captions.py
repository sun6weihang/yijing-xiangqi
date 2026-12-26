"""Add the walkthrough's captions and MP4 chapter markers. Only local screenshots and lettering are used."""
import json
import os
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

base = Path(__file__).resolve().parent
media = base / "out" / "demo"
meta = json.loads((media / "scenes.json").read_text(encoding="utf8"))
fps, frames, chapters = meta["fps"], meta["frames"], meta["chapters"]
font_dir = Path(os.getenv("WINDIR", "C:/Windows")) / "Fonts"
title = ImageFont.truetype(str(font_dir / "msyhbd.ttc"), 26)
number = ImageFont.truetype(str(font_dir / "arialbd.ttf"), 22)
body = ImageFont.truetype(str(font_dir / "msyh.ttc"), 27)
screen = media / "screen.mp4"
target = Path(sys.argv[1]) if len(sys.argv)>1 else media / "walkthrough.mp4"
target.parent.mkdir(parents=True,exist_ok=True)
width, height = 1600, 90

def paint(scene):
    strip = Image.new("RGB", (width,height), "#102f2b")
    draw = ImageDraw.Draw(strip)
    draw.rectangle((0,0,width,3), fill="#265049")
    draw.rounded_rectangle((44,26,95,67), radius=8, fill="#b43b28")
    draw.text((69,46), f"{scene['no']:02}", anchor="mm", font=number, fill="#fff9e8")
    draw.text((116,45), scene["label"], font=title, anchor="lm", fill="#f6dbab")
    draw.line((303,29,303,65), fill="#527168", width=2)
    text=scene["sub"]
    assert draw.textlength(text,font=body)<width-375, text
    assert draw.textlength(scene["label"],font=title)<180
    draw.text((342,45),text, font=body, anchor="lm", fill="#f9fbf1")
    return strip

def stamp(i):
    ms=round(i*1000/fps)
    return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"

outline = [";FFMETADATA1","title=弈境中国象棋功能演示","artist=弈境"]
srt=[]
markers=[]
for i,scene in enumerate(chapters):
    end=chapters[i+1]["frame"] if i+1<len(chapters) else frames
    scene["end"]=end
    srt.extend([str(i+1),stamp(scene["frame"])+" --> "+stamp(end),scene["sub"],""])
    if i==0 or chapters[i-1]["no"]!=scene["no"]:
        markers.append((scene["frame"],["人机对弈与评审","本地双人与复盘","残局与离线补传","联机与观战","排行榜与开局"][scene["no"]-1]))
for i,(beg,label) in enumerate(markers):
    end=markers[i+1][0] if i+1<len(markers) else frames
    outline.extend(["[CHAPTER]",f"TIMEBASE=1/{fps}",f"START={beg}",f"END={end}",f"title={label}"])
(media/"chapters.ffmeta").write_text("\n".join(outline)+"\n",encoding="utf8")
(media/"walkthrough.srt").write_text("\n".join(srt),encoding="utf-8-sig")
cmd=[os.getenv("FFMPEG_PATH","ffmpeg"),"-v","error","-y","-i",str(screen),
     "-f","rawvideo","-pixel_format","rgb24","-video_size",f"{width}x{height}","-framerate",str(fps),"-i","pipe:0",
     "-f","ffmetadata","-i",str(media/"chapters.ffmeta"),
     "-filter_complex","[1:v]scale=out_color_matrix=bt709,format=yuv420p[bar];[0:v][bar]vstack=inputs=2:shortest=1[film]",
     "-map","[film]","-map_metadata","2","-map_chapters","2","-an","-c:v","libx264","-crf","16","-preset","fast",
     "-threads","5","-colorspace","bt709","-color_trc","bt709","-color_primaries","bt709","-pix_fmt","yuv420p",
     "-movflags","+faststart",str(target)]
with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
    for scene in chapters:
        strip=paint(scene)
        draw=ImageDraw.Draw(strip)
        for i in range(scene["frame"],scene["end"]):
            draw.rectangle((0,0,round((i+1)/frames*width),3),fill="#e0b778")
            proc.stdin.write(strip.tobytes())
    proc.stdin.close()
    if proc.wait()!=0: raise RuntimeError("Unable to encode the video")
print(target, target.stat().st_size, "bytes", frames, "frames at",fps,"fps")
