"""Windows host: Python 3.11 x64 with msilib, FFmpeg and Go. No network at runtime."""
import base64, json, msilib, os, plistlib, struct, subprocess, sys, zipfile
from msilib import schema, sequence
from pathlib import Path

here = Path(__file__).resolve().parent
os.chdir(here)
public = here.parents[1] / "public"
out = Path(sys.argv[1]).resolve()
build = Path(sys.argv[2]).resolve()
build.mkdir(parents=True, exist_ok=True)
assert out.is_dir()
title = "EconMind Music Box"
image = public / "images/christmas/music-box.webp"
assets = build / "media.go"
lamps = json.loads((public.parent / "components/medals/globe-lights.json").read_text())
points = ",".join("{%s,%s}" % (x, y) for x, y in lamps)
assets.write_text("package main\nfunc init() {\n" + "".join(
    '%s = "%s"\n' % (key, base64.b64encode(src.read_bytes()).decode())
    for key, src in (("art",image),("tune",public / "audio/snow-globe.mp3")))
    + "lamps = [][2]float32{" + points + "}\n}\n")
overlay = build / "overlay.json"
overlay.write_text(json.dumps({"Replace": {str(here/"media.go"):str(assets)}}))

def compile_pet(system, arch, name):
    exe = build / name
    flags = "-s -w" + (" -H=windowsgui" if system=="windows" else "")
    subprocess.run(["go","build","-trimpath","-mod=readonly","-buildvcs=false",
                    "-overlay",str(overlay),"-ldflags",flags,"-o",str(exe),"."],
                   env=dict(os.environ,GOOS=system,GOARCH=arch,CGO_ENABLED="0"),check=True)
    return exe

def windows():
    exe = compile_pet("windows","amd64","MusicBox.exe")
    subprocess.run([exe,"--check"],check=True,timeout=20)
    package = out/"EconMind-Music-Box-Windows-x64.msi"
    if package.exists(): raise FileExistsError(package)
    db = msilib.init_database(str(package), schema, title, "{A470B01C-7657-47FF-92B3-33E0B7462674}", "1.0.0","EconMind")
    summary=db.GetSummaryInformation(2)
    summary.SetProperty(msilib.PID_WORDCOUNT,10) # Compressed, no elevated privileges.
    summary.Persist()
    add=lambda table,rows: msilib.add_data(db,table,rows)
    add("InstallExecuteSequence",sequence.InstallExecuteSequence)
    add("InstallUISequence",[row for row in sequence.InstallUISequence if row[2]>0])
    add("Property",[("ARPNOMODIFY","1"),("INSTALLLEVEL","1")])
    add("Directory",[("TARGETDIR",None,"SourceDir"),("LocalAppDataFolder","TARGETDIR","."),
        ("ProgramMenuFolder","TARGETDIR","."),("APPDIR","LocalAppDataFolder","EMBOX|EconMind Music Box")])
    add("Feature",[("Player",None,title,None,1,1,"APPDIR",0)])
    add("Component",[("MusicBox","{D86A76F8-C21E-49B7-BDB0-78A8FD6FA943}","APPDIR",260,None,"Installed")])
    add("Registry",[("Installed",1,r"Software\EconMind\MusicBox","Installed","#1","MusicBox")])
    add("FeatureComponents",[("Player","MusicBox")])
    cab=msilib.CAB("Media.cab")
    cab.append(str(exe),exe.name,"AppExe")
    add("File",[("AppExe","MusicBox","MUSICBOX.EXE|MusicBox.exe",exe.stat().st_size,None,None,512,1)])
    add("Shortcut",[("StartPet","ProgramMenuFolder","EMBOX|"+title,"MusicBox","[#AppExe]",None,title,None,None,None,1,"APPDIR")])
    cab.commit(db)
    db.Commit()
    print(package,flush=True)

def mac():
    # Universal Mach-O, retaining the linker's per-slice signatures.
    fat = bytearray(16384)
    struct.pack_into(">II",fat,0,0xcafebabe,2)
    for i, arch in enumerate(("arm64","amd64")):
        binary=compile_pet("darwin",arch,arch).read_bytes()
        magic,cpu,sub=struct.unpack_from("<III",binary)
        assert magic==0xfeedfacf and cpu==(0x100000c,0x1000007)[i]
        fat.extend(bytes(-len(fat)%16384))
        struct.pack_into(">IIIII",fat,8+i*20,cpu,sub,len(fat),len(binary),14)
        fat.extend(binary)
    info=dict(CFBundleName=title,CFBundleDisplayName=title,CFBundleExecutable="MusicBox",
              CFBundleIconFile="Globe.icns",CFBundleIdentifier="group.econmind.musicbox",
              CFBundlePackageType="APPL",CFBundleVersion="1",CFBundleShortVersionString="1.0.0",
              LSMinimumSystemVersion="14.0",NSHighResolutionCapable=True)
    icons=b""
    for kind,n in [(b"ic07",128),(b"ic08",256),(b"ic09",512)]:
        png=subprocess.check_output(["ffmpeg","-v","error","-i",str(image),"-vf",f"scale={n}:{n}","-c:v","png","-f","image2pipe","-"])
        icons+=kind+struct.pack(">I",8+len(png))+png
    package=out/"EconMind-Music-Box-macOS-Universal.zip"
    with zipfile.ZipFile(package,"x",zipfile.ZIP_DEFLATED) as z:
        prefix=title+".app/Contents/"
        for name,data,mode in [("Info.plist",plistlib.dumps(info),0o100644),
                              ("MacOS/MusicBox",fat,0o100755),
                              ("Resources/Globe.icns",b"icns"+struct.pack(">I",len(icons)+8)+icons,0o100644)]:
            entry=zipfile.ZipInfo(prefix+name)
            entry.create_system=3
            entry.external_attr=mode<<16
            z.writestr(entry,data,compress_type=zipfile.ZIP_DEFLATED)
    print(package,flush=True)

if "mac" not in sys.argv[3:]: windows()
if "win" not in sys.argv[3:]: mac()
