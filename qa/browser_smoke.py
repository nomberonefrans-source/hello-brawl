#!/usr/bin/env python3
"""Offline browser smoke test. Set BROWSER_EXE to a Chromium executable.
Requires Python Playwright, Pillow, ffmpeg. Test video and browser profile are temporary."""
import io, json, os, shutil, subprocess, tempfile
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image, ImageChops, ImageStat
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
checks = []
external = []
errors = []

def ok(name, condition, detail=None):
    checks.append({"name":name,"pass":bool(condition),"detail":detail})
    if not condition: raise AssertionError(f"{name}: {detail}")

def cap(el):
    return Image.open(io.BytesIO(el.screenshot(type="png"))).convert("RGB")

def l1(a,b):
    return round(sum(ImageStat.Stat(ImageChops.difference(a,b)).mean)/3,3)

with tempfile.TemporaryDirectory() as tmp:
    clip=Path(tmp)/"qatest.webm"
    subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=0x283046:s=256x144:r=12:d=6",
        "-vf","drawbox=x=174:y=46:w=20:h=50:c=0xfa5248:t=fill,drawbox=x=62:y=81:w=32:h=15:c=0x6097de:t=fill",
        "-c:v","libvpx","-threads","1","-b:v","220k",str(clip)],check=True)
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.environ.get("BROWSER_EXE") or shutil.which("chromium"),args=["--no-sandbox","--disable-dev-shm-usage"],headless=True)
        ctx=b.new_context(viewport={"width":1140,"height":768},device_scale_factor=1,offline=True)
        page=ctx.new_page(); page.set_default_timeout(8000)
        page.on("request",lambda r: external.append(r.url) if urlparse(r.url).scheme in ("http","https","wss","ws") else None)
        page.on("pageerror",lambda ex: errors.append(str(ex)))
        page.goto((ROOT/"assets/index.html").as_uri()); canvas=page.locator("#screen")
        page.wait_for_function("typeof HBRenderer==='function' && typeof HBControls==='function' && !!document.querySelector('#stretch')")
        ok("boot",canvas.is_visible() and page.locator("#sourceTag").is_visible())
        # Choose a clip through the same DOM file input handed to the native picker.
        page.locator("#pickFile").set_input_files(str(clip)); v=page.locator("#sourcePlayer")
        page.wait_for_function("document.querySelector('video').readyState>=2")
        ok("local-clip-only",v.evaluate("e=>e.currentSrc.startsWith('blob:')"))
        ok("filename",clip.name in page.locator("#filename").inner_text())
        # Pause on one decoded frame so changes are measured against identical footage.
        if not v.evaluate("e=>e.paused"): page.locator("#play").click()
        v.evaluate("e=>{e.currentTime=0.5}"); page.wait_for_timeout(350)
        base=cap(canvas); ok("decoded-frame",max(ImageStat.Stat(base).stddev)>10)
        page.locator("#stretch").focus(); page.keyboard.press("End"); page.wait_for_timeout(200)
        wide=cap(canvas)
        def red_x(frame):
            pts=[x for y in range(frame.height//4,frame.height*3//4,2) for x in range(frame.width//2,frame.width-4,2) if (lambda rgb: rgb[0]>135 and rgb[0]>1.55*rgb[1] and rgb[0]>1.35*rgb[2])(frame.getpixel((x,y)))]
            return round(sum(pts)/len(pts),2) if pts else -1
        a,c=red_x(base),red_x(wide);ok("horizontal-stretch-changes-image",a>0 and c>a+3,{"x_before":a,"x_after":c})
        page.locator("#resetFrame").click(); page.wait_for_timeout(150);ok("frame-reset",l1(base,cap(canvas))<1)
        page.locator("#blur").focus();page.keyboard.press("End");ok("trail-control",float(page.locator("#blur").input_value())>0)
        page.locator("#reduceMotion").check();ok("reduced-motion",page.locator("#reduceMotion").is_checked());page.locator("#resetFrame").click()
        page.locator("[data-pane=color]").click();page.locator("#saturation").focus();page.keyboard.press("Home");page.wait_for_timeout(200)
        gray=cap(canvas);ok("saturation-changes-pixels",l1(base,gray)>2,l1(base,gray))
        page.locator("#resetColor").click();page.wait_for_timeout(150);ok("color-reset",l1(base,cap(canvas))<1)
        for name in ["exposure","contrast","warmth"]:
            li=page.locator("#"+name); li.focus(); page.keyboard.press("End");page.wait_for_timeout(175)
            delta=l1(base,cap(canvas));ok(f"{name}-changes-pixels",delta>0.45,delta)
            page.locator("#resetColor").click();page.wait_for_timeout(115)
        page.locator("[data-pane=controls]").click()
        host=page.locator("#controlLayer"); buttons=host.get_by_role("button")
        ok("manual-overlay",buttons.count()>=3,buttons.count()); first=buttons.first
        orig=first.bounding_box();page.locator("#scale").focus();page.keyboard.press("Home");page.wait_for_timeout(150)
        small=first.bounding_box();ok("tiny-controls",small["width"]<orig["width"]*.55,{"normal":orig["width"],"small":small["width"]})
        page.locator("#editControls").click();before=first.bounding_box()
        page.mouse.move(before["x"]+before["width"]/2,before["y"]+before["height"]/2);page.mouse.down();page.mouse.move(before["x"]+before["width"]/2+45,before["y"]+before["height"]/2-30,steps=5);page.mouse.up()
        after=first.bounding_box();ok("manual-drag",abs(after["x"]-before["x"])+abs(after["y"]-before["y"])>15)
        page.locator("#resetControls").click();page.wait_for_timeout(180);restored=first.bounding_box()
        ok("layout-reset",abs(restored["width"]-orig["width"])<2 and abs(restored["x"]-orig["x"])<2)
        page.locator("#clean").click();ok("clean-mode",not page.locator(".inspector").is_visible() and canvas.is_visible());page.locator("#exitClean").click()
        ok("clean-mode-return",page.locator(".inspector").is_visible())
        page.locator("#demo").click();ok("return-demo",not bool(v.evaluate("e=>e.getAttribute('src')")))
        page.set_viewport_size({"width":360,"height":750});page.wait_for_timeout(150)
        ok("portrait-no-horizontal-overflow",page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
        ok("offline-no-network",not external,external);ok("no-runtime-exceptions",not errors,errors); b.close()
print(json.dumps({"result":"PASS","checks":checks},ensure_ascii=False,indent=2))
