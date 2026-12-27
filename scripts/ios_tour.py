"""시뮬레이터에서 아이폰 앱을 통째로 열어 눌러 보고, 그림과 기록을 남긴다 — 백엔드 update215. 맥에서만 돈다(GitHub Actions 의 ios-tour).

    python scripts/ios_tour.py put                        시험 조각(tests/ios_tour.js)을 지을 화면 묶음에 넣는다(npx cap sync ios 다음, 짓기 전)
    python scripts/ios_tour.py build <짓는 폴더>            앱과 손(app/ios/Hand)을 시뮬레이터용으로 짓는다
    python scripts/ios_tour.py run <짓는 폴더> <그림 폴더>    시뮬레이터를 켜고 앱을 깔아 장면을 차례로 돈다

맥이 없어서 실제 앱을 여기서 처음 열어 본다. 무엇을 어떻게 누르나:
  화면 안   앱에 넣은 조각이 일감 파일을 읽어 앱 화면 안에서 누르고 읽는다(답은 앱의 표준 출력)
  화면 밖   홈 화면, 위젯, 알림, 권한 창, 공유 창, 키보드는 UI 시험 하나(Hand)가 손가락처럼 누른다
장면 하나가 안 되면 까닭을 적고 다음 장면으로 간다. 앱이 아예 안 열릴 때만 실패로 끝난다: 무엇이 맞고 틀린지는 사람이 그림과 기록(tour.txt)을 보고 정한다.
로그인은 하지 않는다. 서버에 쓰는 것도 없다. 표준 라이브러리만 쓴다.
"""
from __future__ import annotations

import json
import os
import platform
import plistlib
import queue
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IOS = ROOT / "app" / "ios"
PUBLIC = IOS / "App" / "App" / "public"  # npx cap sync ios 가 앱에 넣는 화면 묶음
SERVANT = ROOT / "tests" / "ios_tour.js"
INTEL = sys.platform == "darwin" and platform.machine() == "x86_64"  # 인텔 맥(macos-26-intel). 시뮬레이터의 앱은 그 맥의 것으로 짓는다
SLOW = 2 if INTEL else 1  # 인텔 맥은 느리다: 쉬는 시간과 기다리는 한도를 이만큼 늘린다(시험 조각의 것도, put)
BUSY = 60  # 앱이 바쁘면 1~2분 멈췄다가 돌아온다(인텔 맥 12/18 셋째: 학번 고르기 93초). 그 전에 안 된 것으로 치고 앱을 다시 열면 앞 장면에서 해 둔 것까지 잃는다
ROOM = Path(os.environ.get("TOUR_ROOM") or "/tmp/ttw-tour")  # 일감을 주고받는 폴더
APP = "com.ttwizard.app"
GROUP = "group.com.ttwizard.app"
SITE = "archi142857.github.io"
DEVICES = Path.home() / "Library" / "Developer" / "CoreSimulator" / "Devices"  # 시뮬레이터 폰들의 폴더(맥)
REPORTS = Path.home() / "Library" / "Logs" / "DiagnosticReports"  # 앱이 꺼지면 맥이 까닭을 적어 두는 곳
NATIVE_TAG = '<script src="js/native.js"></script>'
SIGNING = (  # 위젯이 앱의 자료를 읽으려면 앱 그룹이 서명에 들어 있어야 한다. 앞에서부터 되는 것으로 짓는다
    ("임시 서명", ["CODE_SIGN_IDENTITY=-", "AD_HOC_CODE_SIGNING_ALLOWED=YES"]),
    ("기본 서명", []),
    ("서명 없음(위젯이 앱의 자료를 못 읽는다)", ["CODE_SIGNING_ALLOWED=NO"]),
)
LINE = re.compile(r"TOUR (hello|got|done|fail|error) (\S+) (\d+)/(\d+) (.*)$")
CALM = "const s = document.createElement('style'); s.textContent = 'html::before, html::after { animation: none !important; }'; document.head.append(s); return true;"
TROUBLE = ("❌", "[error]", "JS Eval error", "STARTUP JS ERROR", "Error loading", "Error calling", "Error: ", "Fatal error")
SILENT = "답하지 않음"  # 앱이 멈췄을 때의 까닭에 든 말
ONCE = ("처음 켜기", "시간표 만들기", "알림 오기", "위젯 누르기")  # 앞에서 해 둔 것에 이어지는 장면: 앱을 다시 연 다음에는 또 돌지 않는다


class Failed(Exception):
    """장면 하나가 안 됐다"""


# ---------------------------------------------------------------- 넣기와 짓기
def put(public: Path = PUBLIC, job: Path | None = None) -> None:
    index = public / "index.html"
    page = index.read_text(encoding="utf-8")
    if page.count(NATIVE_TAG) != 1 or "js/tour.js" in page:
        raise SystemExit(f"{index}: 앱 연결 줄이 하나가 아니거나 시험 조각이 이미 있다")
    text = SERVANT.read_text(encoding="utf-8")
    if text.count("__JOB__") != 1:
        raise SystemExit("tests/ios_tour.js: __JOB__ 자리가 하나가 아니다")
    slow = f"window.tourSlow = {SLOW};\n" if SLOW > 1 else ""
    (public / "js" / "tour.js").write_text(slow + text.replace("__JOB__", (job or ROOM / "page" / "job.js").as_posix()), encoding="utf-8")
    index.write_text(page.replace(NATIVE_TAG, NATIVE_TAG + '<script src="js/tour.js"></script>'), encoding="utf-8")
    print(f"시험 조각을 넣음: {index}")


def build(out: Path) -> None:
    common = ["-sdk", "iphonesimulator", "-destination", "generic/platform=iOS Simulator", "-derivedDataPath", str(out), f"ARCHS={'x86_64' if INTEL else 'arm64'}", "ONLY_ACTIVE_ARCH=YES"]
    for name, flags in SIGNING:
        print(f"앱 짓기: {name}", flush=True)
        done = subprocess.run(["xcodebuild", "-project", str(IOS / "App" / "App.xcodeproj"), "-scheme", "App", "-configuration", "Debug", *common, *flags, "build"])
        if done.returncode == 0:
            (out / "signing.txt").write_text(name, encoding="utf-8")
            break
    else:
        raise SystemExit("앱을 짓지 못했다")
    print("손 짓기", flush=True)
    hand = subprocess.run(["xcodebuild", "-project", str(IOS / "Hand" / "Hand.xcodeproj"), "-scheme", "Hand", *common, "build-for-testing"])
    if hand.returncode:
        print("::warning::손(app/ios/Hand)을 짓지 못했다. 화면 안의 장면만 돈다")


# ---------------------------------------------------------------- 시뮬레이터
def simctl(*args: str, wait: float = 120, check: bool = True) -> str:
    done = subprocess.run(["xcrun", "simctl", *args], capture_output=True, text=True, timeout=wait * SLOW)
    if check and done.returncode:
        raise Failed(f"simctl {args[0]}: {(done.stderr or done.stdout).strip()[:300]}")
    return done.stdout


def busy(path: Path) -> list[str]:
    """맥에서 CPU 를 많이 쓰는 것 25개를 path 에 적는다(pid, %cpu, 지난 시간, 이름). ps 의 줄을 다 돌려준다"""
    rows = subprocess.run(["ps", "-A", "-r", "-o", "pid=", "-o", "%cpu=", "-o", "etime=", "-o", "comm="], capture_output=True, text=True, timeout=60).stdout.splitlines()
    path.write_text("\n".join(rows[:25]) + "\n", encoding="utf-8")
    return rows


def pick_phones(found: dict) -> tuple[str, list[tuple[str, str, str]]]:
    """(iOS 이름, [(짧은 이름, 기기 이름, 기기 종류)]). 큰 노치 폰, 홈 단추가 있는 작은 폰, 가장 큰 폰"""
    runtimes = [r for r in found["runtimes"] if r.get("isAvailable") and r.get("platform", "iOS") == "iOS" and "iOS" in r["name"]]
    if not runtimes:
        raise SystemExit("iOS 시뮬레이터가 없다")
    best = max(runtimes, key=lambda r: [int(x) for x in re.findall(r"\d+", r["version"])])
    can = {t["identifier"] for t in best.get("supportedDeviceTypes") or []}
    kinds = [(t["name"], t["identifier"]) for t in found["devicetypes"] if not can or t["identifier"] in can]

    def newest(rule: str) -> tuple[str, str] | None:
        hits = [(int((re.match(rule, n).group(1) if re.match(rule, n).groups() else 0) or 0), n, i) for n, i in kinds if re.match(rule, n)]
        return max(hits)[1:] if hits else None

    out = []
    for short, rules in (("pro", (r"iPhone (\d+) Pro$", r"iPhone (\d+)$")), ("se", (r"iPhone SE \((\d).. generation\)$", r"iPhone (\d+)e$")), ("max", (r"iPhone (\d+) Pro Max$", r"iPhone (\d+) Plus$"))):
        hit = next((h for h in map(newest, rules) if h), None)
        if hit:
            out.append((short, *hit))
    return best["identifier"], out


class Phone:
    """시뮬레이터 한 대"""

    def __init__(self, short: str, name: str, kind: str, runtime: str, korean: bool = False):
        self.short, self.name, self.korean = short, name, korean
        self.udid = simctl("create", f"TTW {short}", kind, runtime).strip()
        self.running: subprocess.Popen | None = None

    def boot(self) -> None:
        self.turn_on()
        try:  # 새 시뮬레이터의 키보드가 처음에 띄우는 '밀어서 입력' 안내를 본 것으로 둔다
            self.tool("spawn", "defaults", "write", "com.apple.keyboard.preferences", "DidShowContinuousPathIntroduction", "-bool", "true")
        except subprocess.TimeoutExpired:
            pass  # 맥이 바쁘면 1분이 넘도록 답이 없을 때가 있다(12/17). 안내가 떠도 다음 장면은 된다

    def turn_on(self) -> None:
        simctl("boot", self.udid, check=False)
        simctl("bootstatus", self.udid, "-b", wait=420)

    def again(self) -> bool:
        """폰을 껐다 켠다. 꺼지지 않아 시뮬레이터를 끝냈으면 참(off)"""
        self.leave()
        forced = self.off()
        self.turn_on()
        return forced

    def off(self) -> bool:
        """폰을 끈다. 맥의 simctl 이 끄기에 답하지 않으면 이 폰의 프로세스와 시뮬레이터 서비스를 끝내고 참. 서비스는 다음 simctl 이 다시 띄운다.
        12/19 다섯째의 17 Pro 는 켜지다 만 손을 치운 뒤 4분씩 두 번 꺼지지 않았고, 두 번째에서 둘러보기 전체가 끝나 다른 두 폰을 못 봤다"""
        try:
            simctl("shutdown", self.udid, check=False)
            return False
        except subprocess.TimeoutExpired:
            pass
        for command in (["pkill", "-9", "-f", self.udid], ["killall", "-9", "com.apple.CoreSimulator.CoreSimulatorService"]):
            try:
                subprocess.run(command, capture_output=True, timeout=60)
            except (subprocess.SubprocessError, OSError):
                pass
        rest(5)
        return True

    def words(self) -> Path:
        return DEVICES / self.udid / "data" / "Library" / "Preferences" / ".GlobalPreferences.plist"

    def language(self) -> str:
        path = self.words()
        return str((plistlib.loads(path.read_bytes()).get("AppleLanguages") or [""])[0]) if path.exists() else ""

    def speak_korean(self) -> None:
        """폰의 말을 한국어로(시스템 창까지 바뀐다). 앱을 깐 다음 폰을 끄고 적는다: 말부터 바꾼 새 폰에는 앱이 깔리지 않았고(12/17 셋째), 켜진 폰에 defaults 로 적는 길은 1분이 넘도록 끝나지 않을 때가 있다(둘째)"""
        path = self.words()
        for _ in range(2):  # 켜지면서 되돌렸으면 한 번 더
            self.off()
            path.parent.mkdir(parents=True, exist_ok=True)
            old = plistlib.loads(path.read_bytes()) if path.exists() else {}
            path.write_bytes(plistlib.dumps({**old, "AppleLanguages": ["ko-KR", "en-US"], "AppleLocale": "ko_KR"}))
            self.turn_on()
            if self.language().startswith("ko"):
                return

    def install(self, app: Path) -> None:
        for left in (2, 1, 0):  # 막 켠 폰이 앱을 받지 못할 때가 있다(12/17 셋째: Failed to create promise). 조금 뒤에, 그래도 안 되면 폰을 껐다 켜고 다시 한다
            try:
                simctl("install", self.udid, str(app), wait=180)
                return
            except (Failed, subprocess.TimeoutExpired):
                if not left:
                    raise
                time.sleep(15)
                if left == 1:
                    self.again()

    def launch(self, sink, log: Path) -> None:
        """앱을 (다시) 열고, 앱이 내보내는 줄마다 sink 를 부른다"""
        self.leave()
        self.running = subprocess.Popen(["xcrun", "simctl", "launch", "--console-pty", "--terminate-running-process", self.udid, APP],
                                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)

        def read(stream) -> None:
            with log.open("a", encoding="utf-8") as f:
                for raw in stream:
                    line = raw.decode("utf-8", errors="replace").rstrip("\r\n")
                    f.write(f"{datetime.now():%H:%M:%S} {line}\n")
                    f.flush()
                    sink(line)

        threading.Thread(target=read, args=(self.running.stdout,), daemon=True).start()

    def leave(self) -> None:
        if self.running and self.running.poll() is None:
            self.running.kill()
        self.running = None

    def gone(self) -> bool:
        """앱이 꺼졌나(앱의 출력을 받던 명령이 끝났다)"""
        return self.running is not None and self.running.poll() is not None

    def shot(self, path: Path) -> None:
        for left in (2, 1, 0):  # 맥이 바쁘면 1분이 넘도록 답이 없을 때가 있다(12/17 큰 지도에서 한 번). 다시 하면 된다
            try:
                simctl("io", self.udid, "screenshot", "--type=png", str(path), wait=45)
                return
            except subprocess.TimeoutExpired:
                if not left:
                    raise
                time.sleep(3)

    def trouble(self, path: Path) -> None:
        """앱이 답하지 않을 때 무엇이 막고 있는지 적어 둔다: 맥에서 CPU 를 많이 쓰는 것, 앱과 웹 화면이 서 있는 자리(sample). 못 적어도 그냥 간다"""
        try:
            rows = busy(Path(f"{path}.cpu.txt"))
            for row in [r for r in rows if r.endswith(("/App.app/App", "/com.apple.WebKit.WebContent"))][:4]:
                pid, _, _, name = row.split(None, 3)
                where = subprocess.run(["sudo", "-n", "sample", pid, "3", "-mayDie", "-file", "/dev/stdout"], capture_output=True, text=True, errors="replace", timeout=120)
                Path(f"{path}.{re.split(r'[/.]', name)[-1]}-{pid}.txt").write_text((where.stdout or where.stderr)[:400_000], encoding="utf-8")
        except (subprocess.SubprocessError, OSError, ValueError) as e:
            print(f"멈춘 까닭을 적지 못함: {e}", flush=True)

    def tool(self, *args: str, wait: float = 60, check: bool = False) -> str:
        """simctl <일> <이 폰> …"""
        return simctl(args[0], self.udid, *args[1:], wait=wait, check=check)

    def groups(self) -> str:
        return self.tool("get_app_container", APP, "groups").strip()

    def layout(self) -> Path:
        """홈 화면 배치(SpringBoard 가 쪽마다 놓인 앱과 위젯을 적어 두는 파일)"""
        return DEVICES / self.udid / "data" / "Library" / "SpringBoard" / "IconState.plist"

    def lay_widgets(self, out: Path) -> str:
        """폰을 끄고 홈 화면 배치에 우리 위젯을 적은 다음 켠다(인텔 맥의 위젯 놓기). 처음 배치는 그림 옆에 -iconstate-0, 적은 것은 -1 로 둔다. 한 일을 한 줄로"""
        if self.running:
            self.running.kill()  # 앱도 폰과 같이 꺼진다. 위젯 누르기가 gone() 으로 꺼진 앱을 알아본다
        self.off()
        path = self.layout()
        try:
            if not path.exists():
                return "홈 화면 배치가 없다(SpringBoard 폴더: " + ", ".join(sorted(p.name for p in path.parent.glob("*"))) + ")"
            raw = path.read_bytes()
            (out / f"{self.short}-iconstate-0.plist").write_bytes(raw)
            layout = plistlib.loads(raw)
            n = lay_out(layout)
            if not n:
                return "홈 화면 배치에 본뜰 위젯이 없다(첫 쪽 칸의 열쇠: " + ", ".join(sorted({k for item in (layout.get("iconLists") or [[]])[0] if isinstance(item, dict) for k in item})) + ")"
            new = plistlib.dumps(layout, fmt=plistlib.FMT_BINARY if raw.startswith(b"bplist") else plistlib.FMT_XML)
            path.write_bytes(new)
            (out / f"{self.short}-iconstate-1.plist").write_bytes(new)
            return f"홈 화면 배치에 위젯 {n}개를 적고 폰을 켬"
        finally:
            self.turn_on()

    def kept(self, out: Path) -> str:
        """켜진 홈 화면이 적어 둔 위젯을 그대로 두었나. 그때의 배치는 그림 옆에 -iconstate-2 로 둔다"""
        path = self.layout()
        if not path.exists():
            return "켠 뒤에 홈 화면 배치가 없다"
        raw = path.read_bytes()
        (out / f"{self.short}-iconstate-2.plist").write_bytes(raw)
        n = len(placed(plistlib.loads(raw), WIDGETS))
        folder = "" if n else "(SpringBoard 폴더: " + ", ".join(sorted(p.name for p in path.parent.glob("*"))) + ")"  # 다른 파일로 되돌렸을 수도 있다
        return f"켠 뒤 홈 화면 배치에 있는 우리 위젯: {n}개{folder}"

    def close(self) -> bool:
        """앱과 폰을 끈다. 꺼지지 않아 시뮬레이터를 끝냈으면 참(off)"""
        self.leave()
        return self.off()


class Page:
    """앱 화면에 일감을 주고 답을 받는다(tests/ios_tour.js 와 한 짝)"""

    def __init__(self, job: Path):
        self.job = job
        job.parent.mkdir(parents=True, exist_ok=True)
        job.unlink(missing_ok=True)
        self.number = 0
        self.parts: dict[tuple[str, str], dict[int, str]] = {}
        self.inbox: queue.Queue = queue.Queue()
        self.errors: list[str] = []

    def feed(self, line: str) -> None:
        m = LINE.search(line)
        if not m:
            if any(mark in line for mark in TROUBLE):
                self.errors.append(line.strip()[:400])
            return
        kind, name, part, of, text = m.groups()
        parts = self.parts.setdefault((kind, name), {})
        parts[int(part)] = text
        if len(parts) < int(of):
            return
        del self.parts[(kind, name)]
        try:
            value = json.loads("".join(parts[i] for i in sorted(parts)))
        except ValueError:
            value = None
        if kind == "error":
            self.errors.append(f"{name}: {value}")
        else:
            self.inbox.put((kind, name, value))

    def hear(self, kinds: tuple[str, ...], name: str, wait: float):
        wait *= SLOW
        end = time.monotonic() + wait
        while (left := end - time.monotonic()) > 0:
            try:
                kind, who, value = self.inbox.get(timeout=min(left, 1))
            except queue.Empty:
                continue
            if who == name and kind in kinds:
                return kind, value
        raise Failed(f"앱이 {wait:g}초 안에 {SILENT}({name})")

    def ask(self, code: str, wait: float = 20):
        self.number += 1
        name = f"j{self.number}-{int(time.time())}"
        fresh = self.job.with_suffix(".new")
        fresh.write_text(f"// {name}\n{code}\n", encoding="utf-8", newline="\n")
        fresh.replace(self.job)
        try:
            self.hear(("got",), name, min(wait, BUSY))  # 바쁜 앱은 일을 받는 것부터 늦다(작은 폰 12/18 넷째: 34초 뒤에 받고 바로 끝냈다)
            self.job.unlink(missing_ok=True)
            kind, value = self.hear(("done", "fail"), name, wait)
        finally:
            self.job.unlink(missing_ok=True)
        if kind == "fail":
            raise Failed(str(value))
        return value


class Hand:
    """화면 밖을 누르는 손(app/ios/Hand 의 UI 시험 하나)"""

    def __init__(self, room: Path, built: Path, log: Path):
        self.room, self.built, self.log = room, built, log
        self.number, self.process, self.mark, self.why = 0, None, 0, ""  # mark: 이번 손이 기록을 적기 시작한 자리, why: 안 켜진 까닭

    def start(self, phone: Phone, wait: float = 240, stall: float = 90, late: float = 60) -> bool:
        """손을 켠다. 안 켜지면 까닭을 why 에 둔다. 손 앱이 'Running tests...' 를 찍고 시험이 시작되기까지는 길어야 74초였는데(12/17~18 둘러보기 열한 번),
        거기서 멈춘 손은 8분을 기다려도 그대로였다(12/18 일곱째 두 폰). 그래서 stall 초가 지나면 그만두고, 폰을 껐다 켜서 다시 하게 한다(visit).
        시험이 시작됐으면 ready.json 은 그 앞의 Set Up 만 지나면 생긴다. 12/19 다섯째에는 손을 켜고 4분 만에 시험이 시작됐는데 Set Up 을 기다리다 손을 껐다. 그래서 시험이 시작되면 late 초는 더 기다린다"""
        shutil.rmtree(self.room, ignore_errors=True)
        self.room.mkdir(parents=True)
        self.number, self.why = 0, ""
        self.mark = self.log.stat().st_size if self.log.exists() else 0
        with self.log.open("ab") as out:  # 맥이 바쁘면 xcodebuild 가 시뮬레이터를 30초(기본) 안에 못 찾고 끝난다(다섯째와 일곱째, 목록에 자리표시 기기만 있다)
            self.process = subprocess.Popen(["xcodebuild", "-project", str(IOS / "Hand" / "Hand.xcodeproj"), "-scheme", "Hand", "-destination", f"platform=iOS Simulator,id={phone.udid}",
                                             "-destination-timeout", str(60 * SLOW), "-derivedDataPath", str(self.built), "-parallel-testing-enabled", "NO", "test-without-building"],
                                            stdout=out, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, env={**os.environ, "TEST_RUNNER_HAND": str(self.room)})
        end, began, test = time.monotonic() + wait * SLOW, None, False
        while time.monotonic() < end and self.process.poll() is None:
            if (self.room / "ready.json").exists():
                return True
            if not test:
                said = self.said()
                if began is None and b"Running tests..." in said:
                    began = time.monotonic()
                if b"Test Case '-[Hand.HandTests testHand]' started" in said:
                    test, end = True, max(end, time.monotonic() + late * SLOW)
                elif began is not None and time.monotonic() > began + stall * SLOW:
                    break
            time.sleep(0.5)
        if self.process.poll() is not None:
            self.why = "시뮬레이터를 못 찾음" if b"Unable to find a device" in self.said() else "xcodebuild 가 끝남"
        else:
            self.why = "시험이 시작된 뒤 멈춤" if test else "손 앱이 뜬 뒤 멈춤" if began is not None else "손 앱이 뜨지 않음"
        self.drop()
        return False

    def said(self) -> bytes:
        """이번 손이 기록에 적은 것"""
        if not self.log.exists():
            return b""
        with self.log.open("rb") as f:
            f.seek(self.mark)
            return f.read()

    def drop(self) -> None:
        """답이 없는 손을 치운다(그대로 두면 다음에 켜는 손과 겹친다)"""
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=30)
            except subprocess.TimeoutExpired:
                self.process.kill()
        self.process = None

    def gone(self) -> bool:
        """손이 죽었나. 홈 화면(SpringBoard)이 꺼졌다 켜지면 UI 시험이 실패로 끝나는데, xcodebuild 는 그 뒤로도 몇 분 남는다(12/18 셋째, 위젯을 놓을 때)"""
        if not self.process or self.process.poll() is not None:
            return True
        return re.search(rb"Test Case '-\[Hand\.HandTests testHand\]' (?:passed|failed)", self.said()) is not None

    def do(self, what: str, names: list[str] | None = None, *, patience: float = 60, **more) -> dict:
        if not self.process:
            return {"ok": False, "why": "손이 없다"}
        self.number += 1
        if SLOW > 1:
            more["wait"] = float(more.get("wait", 5)) * SLOW
        fresh = self.room / f"{self.number}.new"
        fresh.write_text(json.dumps({"do": what, "names": names or [], **more}, ensure_ascii=False), encoding="utf-8")
        fresh.replace(self.room / f"{self.number}.json")
        answer = self.room / f"{self.number}.out.json"
        end = time.monotonic() + patience * SLOW + float(more.get("wait", 5))
        look = time.monotonic()  # 시험이 끝났나 기록을 볼 때
        while time.monotonic() < end:
            if answer.exists():
                try:
                    return json.loads(answer.read_text(encoding="utf-8"))
                except PermissionError:  # 윈도에서 시험할 때: 갓 이름을 바꾼 파일이 잠깐 잠겨 있다. 다음 바퀴에 읽는다
                    pass
            if self.process.poll() is not None:
                self.process = None
                return {"ok": False, "why": "손이 멈췄다"}
            if time.monotonic() >= look:  # 시험이 떨어져 끝나도 xcodebuild 는 몇 분 남는다(gone). 그동안 답을 기다리지 않는다(12/19 둘째: 띠를 누르다 손이 죽고, 남은 일마다 2분씩 기다렸다)
                if self.gone():
                    self.drop()
                    return {"ok": False, "why": "손이 멈췄다"}
                look = time.monotonic() + 2
            time.sleep(0.1)
        return {"ok": False, "why": "손이 답하지 않는다"}

    def stop(self) -> None:
        if not self.process:
            return
        (self.room / f"{self.number + 1}.json").write_text('{"do": "stop"}', encoding="utf-8")
        try:
            self.process.wait(timeout=60)
        except subprocess.TimeoutExpired:
            pass
        self.drop()


# ---------------------------------------------------------------- 장면을 도는 사람
def rest(seconds: float) -> None:
    """움직임이 끝나기를 기다린다"""
    time.sleep(seconds * SLOW)


class Tour:
    def __init__(self, phone, page: Page, hand, out: Path, minutes: float = 60):
        self.phone, self.page, self.hand, self.out = phone, page, hand, out
        self.count, self.lines, self.results = 0, [], []
        self.cut = 0  # 일부러 인터넷을 끊은 장면에서 난 오류의 수
        self.calm = False  # 손이 누르는 동안 눈 내리는 것을 멈춘다: 끝나지 않는 애니메이션이 있으면 UI 시험이 누를 때마다 멎기를 한참 기다린다
        self.end = time.monotonic() + minutes * 60 * SLOW
        self.launched = self.due = None  # 앱을 연 때, 걸어 둔 알림이 올 때
        self.armed = None  # 지어낸 수업을 넘긴 앱을 연 때(launched). 앱을 다시 열면 앱이 제 자료를 위젯에 넘겨서 달라진다
        out.mkdir(parents=True, exist_ok=True)

    def say(self, text: str) -> None:
        self.lines.append(text)
        print(text, flush=True)
        with (self.out / "tour.txt").open("a", encoding="utf-8") as f:
            f.write(text + "\n")

    def open(self, wait: float = 60) -> dict:
        """앱을 (다시) 연다. 답이 없으면 까닭을 적어 두고 한 번 더 연다(인텔 맥에서 2분 넘게 빈 화면일 때가 두 번 있었다, 12/18)"""
        for left in (1, 0):
            while not self.page.inbox.empty():
                self.page.inbox.get_nowait()
            self.launched = time.time()
            self.phone.launch(self.page.feed, self.out / f"{self.phone.short}-console.txt")
            try:
                hello = self.page.hear(("hello",), "page", wait)[1]
                if self.calm:
                    self.js(CALM)
                return hello
            except Failed as e:
                if not left:
                    raise
                self.say(f"   {e}: 한 번 더 엶")
                self.trouble()

    def trouble(self) -> None:
        self.phone.trouble(self.out / f"{self.phone.short}-{self.count + 1:02d}-stuck-{datetime.now():%H%M%S}")

    def js(self, code: str, wait: float = 20):
        return self.page.ask(code, max(wait, BUSY))  # 일찍 답하면 바로 돌아온다. 늘린 한도는 앱이 멈췄을 때만 쓴다

    def touch(self, sel: str, text: str = "", pause: float = 1.2) -> None:
        """화면 안의 것을 손가락으로 누른다. click 은 스크립트가 누르는 것이라 웹뷰가 사람이 누른 것으로 치지 않는다"""
        box = self.js(f"return T.box({json.dumps(sel)}, {json.dumps(text, ensure_ascii=False)});")
        if not box:
            raise Failed(f"누를 것이 없다: {sel} {text}")
        self.hand.do("point", at=[box["x"] + box["w"] / 2, box["y"] + box["h"] / 2], seconds=0.1)
        rest(pause)

    def name(self) -> str:
        return self.js("return T.name();")

    def until(self, test: str, wait: float = 10, what: str = ""):
        return self.js(f"return await T.until(() => ({test}), {int(wait * 1000)}, {json.dumps(what or test[:80], ensure_ascii=False)});", wait + 6)

    def click(self, sel: str, text: str = "", pause: float = 0.45, must: bool = True) -> bool:
        done = self.js(f"return await T.click({json.dumps(sel)}, {json.dumps(text, ensure_ascii=False)}, {int(pause * 1000)});", pause + 15)
        if must and not done:
            raise Failed(f"누를 것이 없다: {sel} {text}")
        return done

    def tab(self, name: str) -> None:
        self.js(f"return await T.tab({json.dumps(name)});", 20)

    def shot(self, slug: str, title: str, look: bool = True) -> Path:
        self.count += 1
        path = self.out / f"{self.phone.short}-{self.count:02d}-{slug}.png"
        try:
            self.phone.shot(path)
            self.say(f"   {path.name}  {title}")
        except subprocess.TimeoutExpired:  # 맥의 simctl 이 세 번 다 답하지 않으면 손이 찍는다. 그림 하나로 장면을 버리면 뒤 장면까지 무너진다(12/19 넷째의 17 Pro: 처음 켜기가 학과 화면에서 끊겨 그 뒤가 다 안 됐다)
            made = self.hand.room / "snap.png"
            made.unlink(missing_ok=True)
            self.hand.do("shot", shot="snap.png")
            if made.exists():
                shutil.move(str(made), str(path))
                self.say(f"   {path.name}  {title}(맥이 못 찍어 손이 찍음)")
            else:
                self.say(f"   {title}: 맥도 손도 못 찍음")
        if look:
            seen = self.js("return T.look();")
            self.say(f"      {seen['name']} 화면 {seen['size']} 보이는 곳 {seen['view']} 여백 {seen['inset']}" + (f" 테마 {seen['theme']}" if seen["theme"] else ""))
            for flaw in seen["flaws"]:
                self.say(f"      흠? {flaw}")
        return path

    def snap(self, slug: str, title: str) -> None:
        """손이 찍는다. 홈 화면을 편집하는 동안에는 아이콘이 흔들려서 인텔 맥의 simctl 이 한 장에 40초쯤 걸리고, 그사이 편집이 저절로 끝난다(12/18)"""
        self.hand.do("shot", shot="snap.png")
        self.keep(self.hand.room / "snap.png", slug, title)

    def keep(self, made: Path, slug: str, title: str) -> None:
        """손이 찍은 그림을 차례에 넣는다"""
        self.count += 1
        path = self.out / f"{self.phone.short}-{self.count:02d}-{slug}.png"
        if made.exists():
            shutil.move(str(made), str(path))
            self.say(f"   {path.name}  {title}")
        else:
            self.say(f"   {title}: 손이 찍지 못함")

    def alive(self) -> None:
        """앱이 답하지 않으면 다시 연다. 꺼진 앱은 바로 열고, 켜져 있으면 바쁜 앱처럼 기다린다(다시 열면 앞 장면에서 해 둔 것을 잃는다)"""
        try:
            self.page.ask("return 1;", 5 if self.phone.gone() else BUSY)
        except Failed:
            self.say("   앱이 " + ("꺼져 있어" if self.phone.gone() else "답하지 않아") + " 다시 엶")
            self.open()

    def mend(self) -> bool:
        """장면 안에서 손이 죽었으면 다시 켠다(장면 사이에서는 visit 이 켠다). 손이 있으면 참"""
        if not self.hand.gone():
            return True
        self.hand.drop()
        ready = self.hand.start(self.phone)
        self.say("      손이 멈춰서 다시 켬: " + ("준비됨" if ready else f"안 켜짐({self.hand.why})"))
        return ready

    def scene(self, title: str, run, cut: bool = False) -> bool:
        if time.monotonic() > self.end:
            self.say(f"■ {title}: 시간이 다 돼서 건너뜀")
            self.results.append((title, None))
            return False
        self.say(f"■ {title}")
        before, start = len(self.page.errors), time.monotonic()
        why = self.play(run)
        if SILENT in why and title not in ONCE:
            self.say("   멈춰서 못 본 장면이라 한 번 더")
            why = self.play(run)
        errors = self.page.errors[before:]
        if cut:
            self.cut += len(errors)
        for line in errors[:12]:
            self.say(f"   오류 {line}")
        self.say(f"   {time.monotonic() - start:.0f}초")
        self.results.append((title, not why))
        return not why

    def play(self, run) -> str:
        """장면을 한 번 돈다. 안 됐으면 그 까닭"""
        try:
            run(self)
            return ""
        except (Failed, subprocess.SubprocessError, OSError, KeyError, TypeError, ValueError) as e:
            why = str(e) or type(e).__name__
            self.say(f"   안 됨: {why}")
            try:
                if SILENT in why:
                    self.trouble()
                self.shot("stuck", "멈춘 자리", look=False)
                self.alive()  # 앱이 꺼졌거나 멈췄으면 다음 장면까지 안 된다
            except (Failed, subprocess.SubprocessError, OSError):
                pass
            return why

    def front(self) -> bool:
        """우리 앱이 앞에 있나"""
        return bool(self.hand.do("state", **{"in": "app"}).get("front"))

    def tree(self, slug: str, place: str = "home") -> None:
        """화면 밖의 것이 어떤 이름으로 있는지 적어 둔다(다음에 무엇을 누를지 정하려고)"""
        answer = self.hand.do("tree", **{"in": place})
        if answer.get("tree"):
            (self.out / f"{self.phone.short}-{self.count:02d}-{slug}.tree.txt").write_text(answer["tree"], encoding="utf-8")

    def tap(self, names: list[str], place: str = "home", kind: str = "button", wait: float = 6, do: str = "tap", **more) -> dict:
        answer = self.hand.do(do, names, **{"in": place, "kind": kind, "wait": wait, **more})
        self.say(f"      손 {do} {names[0] if names else kind}: " + (f"{answer.get('label', '')!r} {answer.get('frame')}" if answer.get("ok") else f"못 함({answer.get('why')})"))
        return answer


# ---------------------------------------------------------------- 장면: 화면 안
PAINT = "performance.getEntriesByName('first-contentful-paint')[0]"  # 화면이 처음 글이나 그림을 그린 때


def drawn(t: Tour) -> None:
    """첫 화면이 그려지기를 기다린다. 그전에 찍으면 시작 색만 있다(12/17, 12/18). 기다려도 모르면 그냥 간다"""
    t.js(f"await T.until(() => {PAINT} && T.inset()[0] > 0, 10000, '그리기').catch(() => 0); return true;", 16)


def first_run(t: Tour) -> None:
    t.until("T.name() === 'view-tour'", 40, "처음 안내")
    drawn(t)
    rest(0.6)
    t.shot("tour", "처음 안내")
    began, first = t.js(f"const p = {PAINT}; return [performance.timeOrigin / 1000, p ? p.startTime / 1000 : 0];")
    t.say(f"      앱을 열고 {began - t.launched:.1f}초 뒤에 화면을 읽기 시작, 그 뒤 첫 글과 그림까지 " + (f"{first:.1f}초" if first else "모름"))
    for _ in range(9):
        t.click("#tour-next", pause=0.7)
        if t.name() != "view-tour":
            break
    t.shot("login", "로그인")
    t.say("      로그인 버튼 " + json.dumps(t.js("return [...document.querySelectorAll('#login-body button, #login-body a')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [T.label(e), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; });"), ensure_ascii=False))
    t.say("      나이대(로그인할 수 없는 나이인가, 답까지 ms) " + json.dumps(t.js("const from = Date.now(); return window.TTW_APP && TTW_APP.tooYoung ? [await TTW_APP.tooYoung(), Date.now() - from] : null;", 10)))
    t.click("button", "건너뛰기")
    if t.name() == "login-skip":
        t.shot("login-skip", "로그인 건너뛰기를 묻는 창")
        t.js("return (await T.click('#login-skip button', '건너뛰기')) || (await T.click('#login-skip button', '넘어'));")
    t.until("T.name() === 'view-dept'", 8, "학과와 학번")
    t.shot("dept", "학과와 학번")
    t.js("await T.pick('#dp-college', '자연과학'); await T.fill('#dp-unit', '생명', 600); return await T.click('#dp-unit-list li, #dp-unit-list [role=option]', '생명과학부');")
    t.js("return await T.pick('#dp-year', '25');")
    t.shot("dept-done", "학과와 학번을 고른 뒤")
    t.click("#dept-done", pause=2.5)
    if t.name() != "view-mine":
        t.shot("notice", "켤 때 뜨는 알림")
        t.js("return await T.close();")
    t.until("T.name() === 'view-mine'", 10, "내 시간표")
    t.shot("mine-empty", "처음 본 내 시간표")


def add_courses(t: Tour) -> None:
    t.tab("mine")
    if not t.click("[data-tt-new]", must=False):
        t.click("#tt-switch")
        t.click("[data-tt-new]")
    t.until("T.name() === 'tt-new'", 6, "새 시간표 시트")
    t.js("await T.pick('#tn-year', '2026'); return await T.pick('#tn-term', '2학기');")
    t.shot("new", "새 시간표 시트")
    t.click("#tn-make", pause=1.2)
    t.js("await T.close(); return T.name();")
    t.click("[data-add=course]", pause=1.0)
    t.until("T.find('#add-q') && !T.find('#add-q').disabled", 25, "과목 추가 검색창이 열리기")  # 새 학기의 편람을 받는 동안은 막혀 있다. 그때 넣은 글은 24초를 기다려도 결과가 안 떴다(12/18 여섯째 17 Pro)
    for word in ("대학 글쓰기 1", "생명과학", "통계학", "경제원론", "물리학"):
        t.js(f"await T.fill('#add-q', {json.dumps(word, ensure_ascii=False)}, 300); return await T.until(() => T.find('#add-list button.btn-add'), 12000, '검색 결과');", 20)
        if word == "통계학":
            t.shot("add", "과목 추가 검색")
        t.js("const b = [...document.querySelectorAll('#add-list button.btn-add')].find((e) => !e.classList.contains('is-on') && e.getClientRects().length); if (!b) return false; b.click(); await T.sleep(500); return true;")
    t.say("      작업자 " + json.dumps(t.js("return T.workers;"), ensure_ascii=False))
    t.js("await T.close(); return T.name();")
    rest(0.8)
    t.shot("mine", "과목을 넣은 내 시간표")
    if t.name() == "nt-ask":
        t.say("      알림을 묻는 창이 떴다")


def timetable(t: Tour) -> None:
    t.tab("mine")
    if t.click("#view-mine [data-item]", pause=0.8, must=False):
        t.shot("item", "과목 시트")
    t.js("return await T.close();")
    t.click("#tt-share", pause=1.6)
    for kind, title in (("image", "공유: 이미지"), ("link", "공유: 링크"), ("cal", "공유: 캘린더")):
        t.click(f"#share-sheet input[value={kind}], #share-sheet [data-kind={kind}]", pause=1.2, must=False)
        t.shot(f"share-{kind}", title)
    t.js("return await T.close();")


def explore(t: Tour) -> None:
    t.tab("explore")
    t.shot("explore", "동선 탐색")
    for word in ("경제원론", "대학 글쓰기", "통계학"):
        t.js(f"await T.fill('#q', {json.dumps(word, ensure_ascii=False)}, 300); return await T.until(() => T.find('#results-list li button.btn-add'), 15000, '검색 결과');", 22)
        t.js("const b = [...document.querySelectorAll('#results-list li button.btn-add')].find((e) => !e.classList.contains('is-on') && e.getClientRects().length); if (b) b.click(); await T.sleep(400); return !!b;")
    t.js("const q = document.querySelector('#q-clear'); if (q) q.click(); document.activeElement && document.activeElement.blur(); await T.sleep(400); return true;")
    t.shot("explore-picked", "과목을 담은 동선 탐색")
    t.click("#run", pause=1.0)
    t.until("T.name() === 'view-result'", 30, "추천 결과")
    rest(1.5)
    t.shot("result", "추천 결과")
    frames = t.js("const b = T.find('#map-expand'); return b && await T.frames(3000, () => b.click());")
    if frames:
        tiles = t.js("return T.tiles('#view-map');")
        t.say(f"      큰 지도를 열고 3초: [프레임, 가장 길게 멈춘 ms] {frames}, 바탕 타일 [모두, 그려진 것] {tiles}")
        t.shot("map", "큰 지도")
    t.say("      작업자 " + json.dumps(t.js("return T.workers;"), ensure_ascii=False))
    t.say("      지도 자료 " + json.dumps(t.js(
        "const out = {}; for (const n of ['basemap', 'routes']) { const a = performance.now(); const r = await Promise.race([fetch('data/' + n + '.json').then((r) => r.text()).then((x) => x.length), T.sleep(15000).then(() => 'no')]); out[n] = [r, Math.round(performance.now() - a)]; } return out;", 40), ensure_ascii=False))


def graduation(t: Tour) -> None:
    t.tab("grad")
    t.until("document.querySelector('#grad-body .rm-map, #grad-body .card, #grad-body .gr-empty')", 30, "졸업 요건")
    for seg, title in (("req", "졸업 요건"), ("taken", "수강한 과목"), ("next", "로드맵")):
        t.click(f"#view-grad input[data-gk='seg:{seg}']", pause=1.4, must=False)
        t.shot(f"grad-{seg}", title)


def others(t: Tour) -> None:
    t.tab("friends")
    t.shot("friends", "친구(로그인 전)")
    t.tab("theme")
    t.shot("theme", "테마")
    t.click("[data-open-info], [data-tab=info], [data-go=info]", pause=0.9)
    t.shot("info", "정보")
    if t.click("#view-info [data-info=notify]", pause=0.9, must=False):
        t.shot("notify", "알림")
        t.click("[data-back]", pause=0.6, must=False)


def dark(t: Tour) -> None:
    t.phone.tool("ui", "appearance", "dark")
    rest(1.5)
    for tab, title in (("mine", "다크: 내 시간표"), ("explore", "다크: 동선 탐색")):
        t.tab(tab)
        t.shot(f"dark-{tab}", title)
    t.phone.tool("ui", "appearance", "light")
    rest(1.0)


# ---------------------------------------------------------------- 장면: 화면 밖
def keyboard(t: Tour) -> None:
    t.open()  # 손이 켜지며 앱이 뒤로 갔다
    for tab, opener, sel in (("explore", "", "#q"), ("mine", "[data-add=course]", "#add-q")):
        t.tab(tab)
        if opener:
            t.click(opener, pause=1.0)
        t.touch(sel, pause=1.6)  # 칸이 없으면 그 까닭으로 멈춘다(처음 안내에 머문 작은 폰, 12/18 넷째)
        t.say("      " + json.dumps(t.js("const a = document.activeElement; return { focus: a && a.id, view: [Math.round(visualViewport.width), Math.round(visualViewport.height), Math.round(visualViewport.offsetTop)], inner: innerHeight, y: Math.round(scrollY) };"), ensure_ascii=False))
        t.hand.do("type", text="economics")
        rest(1.2)
        t.shot(f"keys-{tab}", "키보드가 올라온 화면")
        t.js("document.activeElement && document.activeElement.blur(); await T.sleep(700); return await T.close();")
        t.shot(f"keys-{tab}-gone", "키보드가 내려간 뒤")


LESSON = "생명과학 1 26동 104호"  # 곧 시작하는 지어낸 수업. 위젯의 수업 칸은 '금 10:30 생명과학 1 26동 104호'라는 단추로 보인다


def soon(now: datetime, key: str = "") -> dict:
    """오늘 곧 시작하는 수업이 든 위젯 자료(지어낸 것). 앱이 넘기는 것과 같은 꼴이다(web/js/timetables.js 의 widgetData). key 는 첫 수업의 열쇠: 시간표에 든 과목의 것이면 알림이나 위젯을 눌렀을 때 그 과목의 시트가 열린다"""
    minute = now.hour * 60 + now.minute

    def lesson(name: str, place: str, building: str, start: int, long: int, color: int, walk: int, origin: str, tree: str) -> dict:
        return {"name": name, "place": place, "start": start, "end": start + long, "color": color, "cls": "req", "k": f"tour-{color}", "b": building, "walk": walk, "from": origin, "tree": tree}

    first = min(minute + 11, 24 * 60 - 5)  # 앱은 자정을 넘는 수업을 버린다(WidgetData.Lesson 은 24:00 까지). 12/19 첫째는 23시 15분에 걸어서 수업이 위젯과 알림에서 빠졌다
    today = [lesson("생명과학 1", "26동 104호", "26", first, min(50, 24 * 60 - first), 1, 8, "home", "star")]
    if key:
        today[0]["k"] = key
    if first + 160 < 24 * 60:
        today.append({**lesson("대학 글쓰기 1", "1동 303호", "1", first + 75, 75, 0, 11, "class", "leaf-1"), "back": 11})
    other = [lesson("통계학", "25동 110호", "25", 630, 75, 3, 12, "home", "trunk"), {**lesson("경제원론 1", "83동 305호", "83", 840, 75, 4, 9, "class", "leaf-6"), "back": 13}]
    days = [today if i == now.weekday() else other if i in (1, 3) else [lesson("물리학 1", "25-1동 108호", "25-1", 660, 75, 5, 11, "home", "leaf-2")] if i < 5 else [] for i in range(7)]
    day = lambda n: (now + timedelta(days=n)).strftime("%Y-%m-%d")  # noqa: E731
    term = {"sem": "2026-2", "id": "tour", "label": "2026년 2학기", "title": "시험 시간표", "from": day(-90), "to": day(30), "start": day(-90), "end": day(25), "skip": [], "untimed": 0, "days": days}
    return {"v": 1, "colors": "item", "home": "gate", "scheme": "system", "themeOff": "", "terms": [term]}


def course(t: Tour) -> tuple[str, str]:
    """내 시간표에 든 첫 과목의 열쇠와 이름. 지어낸 수업에 이 열쇠를 달면 알림이나 위젯을 눌렀을 때 그 과목의 시트가 열려야 한다"""
    t.tab("mine")
    key, title = t.js("const b = T.find('#view-mine [data-item]'); return b ? [b.dataset.item, T.label(b).slice(0, 40)] : ['', ''];")
    return key, title


def arm(t: Tour) -> None:
    """곧 시작하는 수업의 알림을 건다. 수업은 지어낸 것이지만 열쇠는 시간표에 든 과목의 것이라, 누르면 그 과목의 시트가 열려야 한다"""
    key, title = course(t)
    now = datetime.now()
    if now.hour * 60 + now.minute + 11 > 24 * 60 - 5:  # 11분 뒤의 수업을 오늘 안에 둘 수 없다(soon). 자정이 지나기를 기다린다
        left = (24 * 60 - now.hour * 60 - now.minute) * 60 - now.second + 10
        t.say(f"      자정이 지나기를 {left}초 기다림")
        time.sleep(left)
    t.due = datetime.now() + timedelta(minutes=3)  # 수업 11분 뒤, 걷기 8분: 출발할 때는 3분 뒤다
    data = soon(datetime.now(), key)
    t.say(f"      누르면 열릴 과목: {title or '없음'}({key})")
    t.say("      건 값 " + json.dumps(t.js(f"const ok = await TTW_APP.updateWidgets({json.dumps(data, ensure_ascii=False)}); const s = await TTW_APP.notify.set({{ classOn: true, lead: 0, bookOn: true }}); return [ok, s];", 40), ensure_ascii=False))
    t.armed = t.launched


def refill(t: Tour) -> None:
    """알림 걸기 뒤에 앱을 다시 열었으면(앞 장면이 안 돼서) 앱이 제 시간표를 위젯에 넘겼다. 지어낸 수업을 다시 넘겨 위젯 누르기가 그 수업을 찾게 한다(12/19 첫째의 17 Pro 와 큰 폰).
    수업 알림은 끈다: 위젯을 놓는 사이에 띠가 오면 손이 누를 것을 가린다. 꺼진 앱을 알림으로 열기가 다시 건다"""
    if t.armed is not None and t.armed == t.launched:
        return
    key, _ = course(t)
    data = json.dumps(soon(datetime.now(), key), ensure_ascii=False)
    t.say("      다시 연 앱이라 지어낸 수업을 다시 넘김 " + json.dumps(t.js(f"const s = await TTW_APP.notify.set({{ classOn: false }}); const ok = await TTW_APP.updateWidgets({data}); return [ok, s && s.classOn];", 40)))
    t.armed = t.launched


def landed(t: Tour) -> None:
    """알림을 눌러 연 앱이 그 과목의 시트를 띄웠나"""
    name = t.name()
    t.say(f"      열린 것: {name} " + json.dumps(t.js("return T.label(T.front() === document ? document.body : T.front()).slice(0, 80);"), ensure_ascii=False))
    if name != "item-sheet":
        raise Failed("앱은 열렸는데 그 과목의 시트가 안 떴다")


def alerts(t: Tour) -> None:
    """알림 권한 창 → 허용 → 곧 시작하는 수업의 알림을 건다. 오는 것은 banner 가 본다. 여기서부터 widget_tap 까지는 앱을 새로 열지 않는다(열면 제 자료를 다시 넘긴다)"""
    t.js("await T.close(); return true;")
    t.say("      권한 전 " + json.dumps(t.js("return await TTW_APP.notify.state();"), ensure_ascii=False))
    if t.js("const s = await TTW_APP.notify.state(); return s && s.permission;") == "prompt":
        t.js("TTW_APP.notify.request().then((s) => { window.tourAsked = s; }); await T.sleep(1500); return true;")
        t.shot("ask", "알림 권한을 묻는 창", look=False)
        t.tap(["Allow", "허용"], wait=10)
        rest(1.0)
        t.say("      권한 뒤 " + json.dumps(t.js("return await T.until(() => window.tourAsked, 8000, '권한 답');"), ensure_ascii=False))
    arm(t)
    t.say("      앱 그룹 " + (t.phone.groups() or "없음"))
    began = time.monotonic()
    t.say(f"      위젯의 지도 그림 {t.js('return await TTW_APP.drawWidgetMaps();', 60)}장, {time.monotonic() - began:.0f}초")


BANNER = {"in": "home", "kind": "", "part": True}  # 알림 띠를 찾는 법
TITLES = [" 출발, ", "NotificationShortLookView"]  # 띠의 이름표는 앱, 때, 제목, 글을 쉼표로 잇는다: 'TT WIZARD, now, 생명과학 1, 10:18 출발, 8분, 26동 104호까지'


def catch(t: Tour) -> bool | None:
    """홈 화면에서 기다리다가 알림의 띠가 오면 누른다. 띠가 왔는데 누르기 전에 올라갔으면 None(알림은 알림 센터에 있다)"""
    due = t.due or datetime.now()
    t.say(f"      알림이 올 때 {due:%H:%M} 무렵, 지금 {datetime.now():%H:%M:%S}")
    end = time.monotonic() + max(20, (due - datetime.now()).total_seconds() + 100)
    while time.monotonic() < end:
        seen = t.hand.do("tap", TITLES, **BANNER, wait=2, shot="banner.png")  # 몇 초면 사라져서 손이 찾자마자 찍고 누른다
        if seen.get("ok"):
            t.say(f"      알림이 옴 {datetime.now():%H:%M:%S} {seen.get('label')!r} {seen.get('frame')}")
            t.keep(t.hand.room / "banner.png", "banner", "수업 알림")
            return True
        if seen.get("why") == "사라졌다":
            t.say(f"      띠가 왔는데 누르기 전에 올라감 {datetime.now():%H:%M:%S}")
            return None
        if not t.mend():  # 손이 죽었으면 다시 켜고 마저 기다린다(12/19 둘째에는 띠를 누르다 죽은 손에 남은 시간을 다 썼다)
            return False
    return False


def banner(t: Tour) -> None:
    """수업 알림이 제때 오는지, 누르면 앱이 그 과목으로 열리는지 본다. 띠를 놓치면 알림 센터에서 누른다"""
    t.hand.do("home")
    if catch(t):
        rest(3)
        if t.front():
            t.shot("banner-open", "알림을 눌러 연 앱")
            return landed(t)
        t.shot("banner-missed", "띠를 눌렀는데 앱이 안 열림", look=False)
    for way in ("tap", "point"):  # 손 탓인지 앱 탓인지: 알림 센터에서 이름으로, 그래도 안 되면 그 자리를
        if not t.mend():
            raise Failed("손이 멈춰서 알림 센터를 못 봤다")
        t.hand.do("point", **{"in": "home", "at": [200, 2], "to": [200, 700], "seconds": 0.05})
        rest(1.5)
        t.shot(f"center-{way}", "알림 센터", look=False)
        t.tree(f"center-{way}")
        spot = t.hand.do("find", TITLES[:1], **BANNER, wait=4)
        if not spot.get("ok"):
            raise Failed("수업 알림이 보이지 않았다")
        x, y, w, h = spot["frame"]
        if way == "tap":
            t.hand.do("tap", TITLES[:1], **BANNER, wait=4)
        else:
            t.hand.do("point", **{"in": "home", "at": [x + w / 2, y + h / 2], "seconds": 0})
        rest(3)
        t.say(f"      알림 센터에서 누름({way}) {spot.get('label')!r} {spot['frame']}: 앱이 " + ("앞에 옴" if t.front() else "안 열림"))
        if t.front():
            t.shot("center-open", "알림 센터에서 눌러 연 앱")
            return landed(t)
        t.hand.do("home")
        rest(1.5)
    raise Failed("알림을 눌러도 앱이 열리지 않는다" + ("(앱이 꺼져 있다)" if t.phone.gone() else ""))


GALLERY = ("next", "today", "today-large", "week", "map", "map-large")  # 위젯 고르는 화면의 차례(Widgets.swift 의 묶음과 크기)
PLACED = (("next", 0), ("today", 1), ("map", 4), ("week", 3))  # 홈 화면에 놓아 볼 것
EDIT = ["Edit", "편집"]  # 홈 화면을 편집하는 중에 왼쪽 위에 보이는 단추
WIDGETS = f"{APP}.widgets"  # 위젯 묶음의 번들 이름(app/ios/App/Widgets)


def parts(item) -> list[dict]:
    """홈 화면 배치의 한 칸에 든 위젯들. 위젯 하나면 그 칸이 위젯이고(elementType: widget), 쌓인 위젯이면 elements 에 든다"""
    if not isinstance(item, dict):
        return []
    if item.get("elementType") == "widget":
        return [item]
    return [w for w in item.get("elements") or [] if isinstance(w, dict) and w.get("elementType") == "widget"]


def placed(layout: dict, bundle: str | None = None) -> list[dict]:
    """홈 화면 배치의 쪽마다 놓인 위젯 칸. bundle 을 주면 그 위젯 묶음(bundleIdentifier)의 것만"""
    return [item for page in layout.get("iconLists") or [] if isinstance(page, list) for item in page
            if any(bundle is None or w.get("bundleIdentifier") == bundle for w in parts(item))]


def lay_out(layout: dict) -> int:
    """홈 화면 배치(IconState.plist)에 우리 위젯을 적는다: 첫 쪽의 기본 위젯(지도, 캘린더) 자리에 주간 위젯(네 줄)을, 둘째 쪽 맨 앞에 다음 수업과 오늘 수업을. 쪽의 수는 그대로 둔다.
    첫 쪽의 기본 위젯을 본떠 종류, 묶음, 앱, 크기만 바꾼다. 적은 위젯의 수, 본뜰 것이 없으면 0.
    iOS 26 시뮬레이터의 위젯 칸(12/18 여섯째): {elementType: widget, widgetIdentifier: 종류(kind), bundleIdentifier: 위젯 묶음, containerBundleIdentifier: 앱,
    gridSize: small/medium/large, uniqueIdentifier, displayIdentifier, iconType: custom, allowsSuggestions, allowsExternalSuggestions}. 쌓인 위젯은 elements 에 위젯마다 앞의 다섯 열쇠가 든다"""
    pages = layout.get("iconLists") or []
    first = pages[0] if pages and isinstance(pages[0], list) else []
    spots = [i for i, item in enumerate(first) if parts(item)]
    if not spots:
        return 0
    model = next((first[i] for i in spots if first[i].get("elementType") == "widget"), first[spots[0]])
    first[spots[0]] = copy_widget(model, "week", "large")
    for i in reversed(spots[1:]):
        del first[i]
    if len(pages) < 2 or not isinstance(pages[1], list):
        return 1
    pages[1][:0] = [copy_widget(model, "next", "small"), copy_widget(model, "today", "medium")]
    return 3


def copy_widget(model: dict, kind: str, size: str) -> dict:
    """본뜬 위젯 칸을 우리 위젯 하나로: 쌓인 위젯이면 맨 앞 것을 꺼내 칸의 열쇠와 합친다. 종류(widgetIdentifier), 묶음, 앱, 크기를 바꾸고 이름표는 새로 단다. 다른 앱의 설정(intent)은 뺀다"""
    widget = {k: v for k, v in {**model, **parts(model)[0]}.items() if k != "elements" and "intent" not in k.lower()}
    widget.update(elementType="widget", widgetIdentifier=kind, bundleIdentifier=WIDGETS, containerBundleIdentifier=APP, gridSize=size,
                  uniqueIdentifier=str(uuid.uuid4()).upper(), displayIdentifier=str(uuid.uuid4()).upper())
    return widget


def edit_home(t: Tour, spot: list[float]) -> None:
    """홈 화면 편집을 열고 바로 편집 단추를 누른다. 편집은 그냥 두면 저절로 끝난다: 2.5초 눌러 열렸는데 그림 한 장 찍는 40초 사이에 끝나 있었다(인텔 맥, 12/18)"""
    if t.tap(EDIT, wait=1).get("ok"):  # 앞 위젯을 놓은 뒤라 아직 편집하는 중이다
        return
    for _ in range(2):
        t.hand.do("point", **{"in": "home", "at": spot, "seconds": 2.5})
        if t.tap(EDIT, wait=3).get("ok"):
            return
        if t.tap(["Edit Home Screen", "홈 화면 편집"], wait=1).get("ok") and t.tap(EDIT, wait=3).get("ok"):  # 위젯이 차서 빈 자리가 없으면 아이콘이나 위젯의 메뉴가 뜬다
            return
    t.tree("home-edit")
    raise Failed("홈 화면 편집이 열리지 않았다")


def gallery(t: Tour, spot: list[float], first: bool) -> None:
    """위젯 고르는 화면을 열고 우리 앱을 찾는다"""
    edit_home(t, spot)
    rest(0.8)
    if not t.tap(["Add Widget", "위젯 추가"], wait=5).get("ok"):
        t.tree("edit-menu")
        raise Failed("위젯 추가 줄이 없다")
    rest(2.0)
    if first:
        t.snap("gallery", "위젯 고르는 화면")
    t.tap(["Search Widgets", "위젯 검색"], kind="search", wait=6)
    t.hand.do("type", text="TT Wizard", **{"in": "home"})
    rest(2.0)
    if first:
        t.snap("gallery-search", "위젯 찾기")
        t.tree("gallery-search")
    if not t.tap(["TT Wizard"], kind="cell", wait=5, part=True).get("ok") and not t.tap(["TT Wizard"], kind="text", wait=3, part=True).get("ok"):
        raise Failed("위젯 목록에 우리 앱이 없다")
    rest(2.0)


def widgets(t: Tour) -> None:
    """홈 화면에 위젯을 놓아 본다: 위젯 고르는 화면의 여섯 장을 보고, 넷을 하나씩 놓는다. 인텔 맥에서는 손으로 놓으면 홈 화면이 꺼져서 배치 파일에 적는다(lay)"""
    t.hand.do("front")
    refill(t)
    size = t.js("return [innerWidth, innerHeight];")
    for _ in range(2):
        t.hand.do("home")
        rest(1.5)
    t.shot("home", "홈 화면", look=False)
    spot = [size[0] / 2, size[1] * 0.72]
    for n, (slug, page) in enumerate(PLACED):
        try:
            gallery(t, spot, n == 0)
        except Failed as e:
            if not INTEL:
                raise
            t.say(f"   위젯 고르는 화면을 못 봄({e}): 배치 파일에는 적는다")  # 인텔 맥의 큰 폰에서 고르는 화면을 찍다가 손이 멎었다(12/19 첫째)
            break
        if n == 0:
            for k, name in enumerate(GALLERY):
                t.snap(f"pick-{name}", f"위젯 고르기 {k + 1}/{len(GALLERY)}")
                if k == 0:
                    t.tree("widget-pick")
                if k + 1 < len(GALLERY):
                    t.hand.do("swipe", text="left", **{"in": "home"})
                    rest(1.2)
            for _ in GALLERY:
                t.hand.do("swipe", text="right", **{"in": "home"})
            rest(1.0)
        if INTEL:
            break
        for _ in range(page):
            t.hand.do("swipe", text="left", **{"in": "home"})
            rest(0.8)
        if not t.tap([" Add Widget", "Add Widget", "위젯 추가", " 위젯 추가"], wait=5).get("ok"):
            raise Failed(f"위젯을 놓는 단추가 없다({slug})")
        rest(2.0)
        t.snap(f"placed-{slug}", f"놓은 직후: {slug}")
    if INTEL:
        lay(t)
    else:
        t.tap(["Done", "완료"], wait=4)
    rest(2.5)
    t.hand.do("home")  # 다시 켠 폰은 홈 화면의 둘째 쪽에서 열리기도 한다(12/19 첫째의 widget-home 은 둘째 쪽, 다음 쪽은 앱 보관함이었다)
    rest(1.5)
    t.shot("widget-home", "홈 화면에 놓은 위젯", look=False)
    t.tree("widget-home")
    t.hand.do("swipe", text="left", **{"in": "home"})
    rest(1.5)
    t.shot("widget-home-2", "홈 화면 다음 쪽", look=False)
    t.phone.tool("ui", "appearance", "dark")
    rest(2.5)
    t.shot("widget-home-2-dark", "홈 화면 다음 쪽(다크)", look=False)
    t.hand.do("home")
    rest(2.0)
    t.shot("widget-home-dark", "홈 화면에 놓은 위젯(다크)", look=False)
    t.phone.tool("ui", "appearance", "light")
    rest(1.0)
    if INTEL:
        t.say("      " + t.phone.kept(t.out))


def lay(t: Tour) -> None:
    """인텔 맥: 위젯 고르는 화면을 닫고, 폰을 끈 채 홈 화면 배치에 위젯을 적는다(Phone.lay_widgets). 손으로 놓으면 놓을 때의 물결 애니메이션(SBHRippleSimulation)에서
    홈 화면이 꺼졌다(12/18 셋째~다섯째. 동작 줄이기를 켜도 같았고, 애플 개발자 포럼에도 같은 꺼짐이 답 없이 올라와 있다). 폰을 다시 켜면 손도 다시 켠다"""
    for _ in range(2):
        t.hand.do("home")
        rest(1.0)
    t.hand.stop()
    t.say("      " + t.phone.lay_widgets(t.out))
    t.say("      손: " + ("준비됨" if t.hand.start(t.phone) else f"안 켜짐({t.hand.why})"))
    rest(5.0)  # 위젯이 그려지기를


def widget_tap(t: Tour) -> None:
    """놓은 주간 위젯에서 수업 칸을 누르면 앱이 그 과목의 시트로 열리나. 앱이 꺼져 있으면(인텔 맥은 위젯을 놓느라 폰을 껐다 켰다) 위젯이 앱을 처음부터 켜는 길을 먼저 보고,
    다시 연 앱에서 한 번 더 본다. 위젯이 켠 앱의 출력은 받지 못해서 그때는 손으로 시트의 글을 찾는다"""
    cold = None
    if t.phone.gone():
        press(t)
        cold = bool(t.hand.do("find", ["수강편람"], **{"in": "app", "kind": "", "part": True}, wait=30).get("ok"))  # 과목 시트에만 있는 글
        t.say("      꺼진 앱에서 그 과목의 시트: " + ("떴다" if cold else "안 보임"))
        rest(1.0)
        t.snap("widget-cold", "꺼진 앱을 위젯으로 연 뒤")  # 손이 찍는다. 위젯이 켠 앱이 일어서는 동안 맥의 simctl 은 세 번 다 90초를 넘겼다(12/19 둘째의 두 폰. 손은 그때도 시트를 찾았다)
        t.tree("widget-cold", "app")
        t.open(150)  # 위젯이 켠 앱을 다시 열 때 맥이 느리다: 12/19 넷째의 큰 폰은 두 번 다 2분 안에 답하지 않았고, 두 번째 것이 그 18초 뒤에 떴다
        key, _ = course(t)
        t.js(f"return await TTW_APP.updateWidgets({json.dumps(soon(datetime.now(), key), ensure_ascii=False)});", 40)  # 다시 연 앱은 제 자료를 넘기려 한다. 이것을 넘기면 그 뒤로는 안 넘긴다
    press(t)
    rest(3.5)
    t.snap("widget-open", "위젯의 수업을 눌러 연 앱")
    landed(t)
    if cold is False:
        raise Failed("켜 둔 앱에서는 되는데, 꺼진 앱을 위젯으로 켜면 그 과목의 시트가 안 뜬다")


def press(t: Tour) -> None:
    """홈 화면 첫 쪽에서 위젯의 그 수업 칸을 누른다. 앱에서 홈으로 나오면 앱 아이콘이 있는 둘째 쪽이 보여서(12/19 셋째의 두 폰) 한 번 더 눌러 첫 쪽으로 간다"""
    for _ in range(2):
        t.hand.do("home")
        rest(1.5)
    if not t.tap([LESSON], wait=10, part=True).get("ok"):
        raise Failed("놓은 위젯에서 그 수업을 찾지 못했다")


def cold(t: Tour) -> None:
    """꺼진 앱을 알림으로 연다: 알림을 걸고 앱을 끈 다음 온 알림을 누르면, 앱이 처음부터 켜지면서 그 과목의 시트를 띄워야 한다. 이렇게 켜진 앱의 출력은 받지 못해서 그림과 나무로 본다"""
    t.open()
    arm(t)
    rest(1.0)
    t.hand.do("quit")
    t.phone.leave()
    t.hand.do("home")
    t.say("      앱이 " + ("아직 앞에 있다" if t.front() else "꺼짐"))
    caught = catch(t)
    if not caught:
        raise Failed("앱이 꺼진 동안 " + ("온 알림의 띠가 누르기 전에 올라갔다" if caught is None else "알림이 오지 않았다"))
    sheet = t.hand.do("find", ["수강편람"], **{"in": "app", "kind": "", "part": True}, wait=20)  # 과목 시트에만 있는 글
    rest(1.0)
    t.shot("cold-open", "꺼진 앱을 알림으로 연 뒤", look=False)
    t.tree("cold-open", "app")
    if not t.front():
        raise Failed("알림을 눌러도 꺼진 앱이 켜지지 않는다")
    t.say("      그 과목의 시트: " + ("떴다" if sheet.get("ok") else "안 보임"))
    if not sheet.get("ok"):
        raise Failed("꺼진 앱은 켜졌는데 그 과목의 시트가 안 떴다")


def share_out(t: Tour) -> None:
    """공유 창: 캘린더 파일, 이미지, 링크를 받는 앱. 이미지를 사진에 저장할 때의 권한 창"""
    t.open()
    t.tab("mine")
    for kind, title in (("cal", "캘린더 파일의 공유 창"), ("image", "이미지의 공유 창"), ("link", "링크의 공유 창")):
        t.click("#tt-share", pause=1.4)
        t.click(f"#share-sheet input[value={kind}], #share-sheet [data-kind={kind}]", pause=1.4, must=False)
        t.click("#sh-apps [data-share=more]", pause=3.0)
        t.shot(f"out-{kind}", title, look=False)
        t.tree(f"out-{kind}", "app")
        if not t.tap(["PopoverDismissRegion", "header.closeButton"], place="app", kind="", wait=4).get("ok"):  # iOS 26 의 공유 창에는 닫기 단추가 없다. 바깥을 누른다
            t.hand.do("swipe", text="down", **{"in": "app"})
        rest(1.2)
        t.js("await T.close(); return T.name();")
    t.click("#tt-share", pause=1.4)
    t.click("#share-sheet input[value=image], #share-sheet [data-kind=image]", pause=1.4, must=False)
    if t.click("#sh-image-field [data-share=save]", pause=2.5, must=False):
        allow = ["Allow", "허용", "Allow Full Access", "OK", "확인"]
        t.tap(allow, wait=20, do="find")  # 창이 늦게 뜰 때가 있다(큰 폰 12/18 넷째: 찍고 5초 기다린 뒤에 떠서 못 눌렀고, 남은 창이 뒤 장면을 막았다)
        t.shot("photos-ask", "사진에 추가해도 되는지 묻는 창", look=False)
        t.tap(allow, wait=5)  # simctl 로 미리 허락하면 앱이 꺼진다
        t.say("      스낵바 " + json.dumps(t.js("return await T.until(() => { const s = document.querySelector('#snackbar'); return s && !s.hidden && s.innerText.trim(); }, 8000, '스낵바').catch(() => '');", 16), ensure_ascii=False))  # 그림부터 찍으면 사라진다
        t.shot("saved", "사진에 저장한 뒤", look=False)
    t.js("return await T.close();")


TABLES = "Object.keys(localStorage).filter((k) => k.startsWith('ttw.timetables@')).reduce((n, k) => n + [].concat(JSON.parse(localStorage[k])).length, 0)"  # 저장된 시간표의 수


def pick(t: Tour) -> None:
    """이미지로 추가(update257): 앱이 띄우는 고르는 창 → 파일 선택은 열었다 닫고, 사진 보관함에서는 앞의 '공유 창'이 저장한 시간표 이미지를 골라 시간표가 하나 더 생기는지.
    시뮬레이터에는 카메라가 없어서, 예전 길(웹뷰의 고르기)의 카메라는 여기서 보이지 않는다"""
    t.open()
    t.tab("mine")
    if not t.js("await window.TTW_APP.imageInfo; return window.TTW_APP.canPickImages === true;"):
        raise Failed("앱이 이미지 고르기를 맡지 않는다")

    def choose(slug: str, name: str) -> None:
        t.click("#items [data-add=image]", pause=1.6)
        t.shot(f"pick-{slug}", "이미지로 추가를 누른 뒤", look=False)
        if not t.tap([name], place="app", kind="", wait=8).get("ok"):
            raise Failed(f"고르는 창에 {name} 이 없다")
        rest(4.0)
        t.shot(f"pick-{slug}-open", name, look=False)
        t.tree(f"pick-{slug}-open", "app")

    choose("files", "파일 선택")
    if not t.tap(["Cancel", "취소"], place="app", kind="", wait=5).get("ok"):
        t.hand.do("swipe", text="down", **{"in": "app"})
    rest(1.5)
    had = t.js(f"return {TABLES};")
    choose("photos", "사진 보관함")
    now = datetime.now()
    today = [f"{now:%B} {now.day}", f"{now.month}월 {now.day}일"]  # 사진의 이름에는 찍은 날이 들어 있다. 오늘 것은 저장한 시간표 이미지뿐이다
    if not t.tap([*today, "Photo", "사진"], place="app", kind="image", wait=10, part=True).get("ok"):
        raise Failed("고를 사진이 없다")
    wrong = "((e) => e && !e.hidden ? e.innerText.trim() : '')(document.querySelector('#items-error'))"
    now, told = t.js(f"await T.until(() => {TABLES} > {had} || {wrong}, 15000, '고른 뒤').catch(() => 0); return [{TABLES}, {wrong}];", 25)
    t.shot("pick-done", "사진을 고른 뒤")
    t.say(f"      시간표 {had}개에서 {now}개로 {told}")
    if now <= had:
        raise Failed(f"시간표가 들어오지 않았다: {told or '아무 말도 없음'}")


def pick_many(t: Tour) -> None:
    """의견에 이미지 추가(update256, update257): 의견 보내기의 `이미지 추가`를 눌러 사진 보관함에서 두 장을 고른다. 줄인 JPEG 둘이 숨긴 칸에 들어오고, 화면이 그것을 한 번 더 줄여 둘 다 보여야 한다. 보내지는 않는다"""
    t.open()
    t.js("await window.TTW_APP.imageInfo;"
         " window.tourPicked = new Promise((r) => document.getElementById('fb-file').addEventListener('change', async (e) => {"
         " const files = [...e.target.files], seen = []; for (const f of files) { const b = await createImageBitmap(f).catch(() => ({})); seen.push([f.name, f.type, f.size, b.width, b.height]); } r(seen); },"
         " { once: true })); return true;")
    t.click("[data-open-info], [data-tab=info], [data-go=info]", pause=0.9)
    t.click("#view-info [data-info=feedback]", pause=1.4)
    t.shot("feedback", "이미지를 추가할 수 있는 의견 보내기")
    t.click("#fb-add", pause=0.2)
    rest(4.0)
    t.shot("pick-many", "여러 장을 고르는 창", look=False)
    for n in (0, 1):
        t.tap(["Photo", "사진"], place="app", kind="image", wait=8, part=True, index=n)
        rest(0.8)
    t.shot("pick-many-on", "두 장에 표시한 뒤", look=False)
    t.tree("pick-many-on", "app")
    t.tap(["Add", "추가", "Done", "완료"], place="app", wait=5)
    got = t.js("return await Promise.race([window.tourPicked, new Promise((r) => setTimeout(() => r(null), 20000))]);", 30) or []
    t.say("      고른 것 " + json.dumps(got))
    if len(got) != 2 or any(kind != "image/jpeg" or not wide or wide * high > 4_010_000 for _, kind, _, wide, high in got):
        raise Failed(f"줄인 두 장이 들어오지 않았다: {got}")
    shown = t.js("const all = () => [...document.querySelectorAll('#fb-imgs img')]; await T.until(() => all().length === 2 && all().every((i) => i.naturalWidth), 20000, '이미지 둘').catch(() => 0);"
                 " return all().map((i) => [i.naturalWidth, i.naturalHeight]);", 30)
    t.shot("feedback-two", "두 장을 추가한 의견 보내기")
    t.say("      화면의 이미지 " + json.dumps(shown))
    if len(shown) != 2 or not all(wide and high for wide, high in shown):
        raise Failed(f"고른 두 장이 화면에 나오지 않았다: {shown}")


def wiped(t: Tour) -> None:
    """기기에 둔 값의 사본(update265): 웹뷰가 하는 것처럼 저장 공간을 통째로 비운다. 켜 둔 채로는 몇 초 안에 제자리로 돌아와야 하고, 비운 채로 껐다 켜면 파일에서 되살려 화면이 한 번 새로 열려야 한다"""
    now = f"[{TABLES}, localStorage.getItem('ttw-kept')]"
    t.open()
    rest(12.0)  # 사본은 10초마다 적는다
    had = t.js(f"return {now};")
    t.js("localStorage.clear(); return true;")
    rest(3.0)
    back = t.js(f"return {now};")
    t.js("const put = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (this !== localStorage) put.call(this, k, v); };"  # 다시 적지 못하게 하고 비운다: 지워지자마자 꺼진 것과 같다
         " localStorage.clear(); return true;")
    rest(2.0)
    t.open()
    rest(4.0)  # 되살리고 새로 연다
    again = t.js(f"return [...{now}, sessionStorage.getItem('ttw.reopened')];")
    t.shot("kept", "저장 공간이 지워진 뒤 다시 연 내 시간표")
    t.say(f"      시간표의 수와 표시: {had} → 켜 둔 채 비움 {back} → 비운 채 껐다 켬 {again}")
    if not had[0] or had[1] != "1":
        raise Failed("비워 볼 시간표나 사본의 표시가 없다")
    if back != had:
        raise Failed("켜 둔 동안 지워진 기록이 돌아오지 않았다")
    if again != [*had, "1"]:
        raise Failed("지워진 채 끈 기록이 돌아오지 않았다")


ADD = ["Add All", "모두 추가"]  # 넣는 창의 단추


def calendar(t: Tour) -> None:
    """캘린더에 추가를 쓰는 사람처럼 끝까지: 공유 시트의 캘린더 → 앱 안 Safari 의 넣는 창 → 모두 추가 → 앱으로 돌아가기 → 캘린더 앱의 그날"""
    t.open()
    t.tab("mine")
    t.click("#tt-share", pause=1.4)
    t.click("#share-sheet input[value=cal], #share-sheet [data-kind=cal]", pause=1.4, must=False)
    t.until("T.find('#sh-apps [data-cal]')", 8, "캘린더 버튼")
    t.shot("cal-share", "캘린더를 고른 공유 시트")
    t.click("#sh-apps [data-cal]", pause=0.2)

    def look(slug: str, title: str) -> None:
        t.shot(f"cal-{slug}", title, look=False)
        t.tree(f"cal-{slug}", "app")

    for n in range(3):  # 저절로 파일로 가서 넣는 창이 떠야 한다. Safari 가 먼저 묻거나 저절로 안 가면 한 번 더 누른다
        rest(4.0)
        look(f"sheet-{n + 1}", "캘린더를 누른 뒤" if not n else f"한 번 더 누른 뒤({n})")
        if t.tap([*ADD, "Allow", "허용", "창 다시 열기"], place="app", kind="", wait=4).get("label") in ADD:
            break
    else:
        raise Failed("일정을 넣는 창이 뜨지 않는다")
    rest(1.5)
    look("added", "모두 추가를 누른 뒤")
    t.tap(["Done", "완료"], place="app", wait=4)
    rest(1.5)
    look("page", "넣는 창을 닫은 뒤의 쪽")
    back = t.tap(["앱으로 돌아가기"], place="app", kind="", wait=4).get("ok")
    rest(1.5)
    t.shot("cal-back", "앱으로 돌아가기를 누른 뒤")
    day = f"calshow:{int((datetime(2026, 12, 9, 12) - datetime(2001, 1, 1, 9)).total_seconds())}"
    t.phone.tool("openurl", day)
    if t.tap(["Continue", "계속"], place="com.apple.mobilecal", wait=5).get("ok"):  # 처음 켠 캘린더 앱의 안내
        t.phone.tool("openurl", day)
    for _ in range(3):  # 캘린더 앱이 처음에 차례로 묻는 것(위치, 알림). 남겨 두면 그날의 일정과 뒤 장면의 그림까지 가린다(12/18)
        if not t.tap(["Don’t Allow", "허용 안 함"], wait=4).get("ok"):
            break
        rest(1.0)
    rest(2.0)
    t.shot("cal-app", "캘린더 앱의 12월 9일", look=False)
    t.open()
    if not back:
        raise Failed("앱으로 돌아가기가 없다")


def turned(t: Tour) -> None:
    """눕히기와, 왼쪽 끝에서 밀어 뒤로 가기"""
    t.tab("mine")
    t.hand.do("turn", text="left")
    rest(2.0)
    t.shot("land-mine", "눕힌 내 시간표")
    t.tab("explore")
    t.shot("land-explore", "눕힌 동선 탐색")
    t.hand.do("turn", text="up")
    rest(2.0)
    t.js("return await T.close();")
    t.touch("[data-tab='mine']")  # 스크립트가 눌러 들어간 화면에서는 세 번 다 밀어도 안 돌아갔다(12/17, 12/18). 웹뷰는 사람이 누르지 않고 생긴 방문 기록을 건너뛴다
    t.touch("[data-tab='theme']")  # 켤 때 연 탭에서 간다. 다른 탭에서 바로 가면 기록을 되감은 뒤(popstate)에 쌓아서, 손가락으로 눌러도 건너뛸 수 있다(12/18 넷째에 안 돌아감)
    t.touch("[data-open-info], [data-tab=info], [data-go=info]")
    was = t.name()
    t.hand.do("point", at=[2, 420], to=[320, 420], seconds=0.05)
    rest(1.5)
    now = t.name()
    t.say(f"      왼쪽 끝에서 밀기: {was} → {now}")
    if now == was:
        raise Failed("왼쪽 끝에서 밀어도 앞 화면으로 안 간다")


def offline(t: Tour) -> None:
    """우리 사이트에 닿지 않을 때 켜기: 받아 둔 지도와 편람으로 되나. 막다가 끊겨도 막은 줄은 지운다"""
    try:
        hosts(True)
        t.open()
        t.until("T.name() === 'view-mine'", 30, "내 시간표")
        rest(2)
        t.shot("off-mine", "끊긴 채 켠 내 시간표")
        t.tab("explore")
        t.js("await T.fill('#q', '경제', 300); return await T.until(() => T.find('#results-list li button.btn-add'), 20000, '검색 결과');", 26)
        t.shot("off-search", "끊긴 채 찾기")
        t.say("      지도 자료 " + json.dumps(t.js("const r = await Promise.race([fetch('data/basemap.json').then((r) => [r.status, r.headers.get('x-ttw-source')]), T.sleep(9000).then(() => 'no')]); return r;", 20), ensure_ascii=False))
    finally:
        hosts(False)


def fresh_offline(t: Tour, app: Path) -> None:
    """새로 깔고 처음 켤 때 인터넷이 없으면: 앱은 열리고 지도 바탕만 나중에 온다"""
    t.phone.leave()
    t.phone.tool("uninstall", APP)
    try:
        hosts(True)
        t.phone.install(app)
        t.open()
        t.until("T.name() === 'view-tour'", 30, "처음 안내")
        drawn(t)
        rest(1.0)
        t.shot("off-first", "인터넷 없이 처음 켠 앱")
        t.js("window.tourMap = null; fetch('data/basemap.json').then((r) => r.text()).then((x) => { window.tourMap = x.length; }); return true;")
        rest(5)
        t.say("      끊긴 동안 지도 " + json.dumps(t.js("return window.tourMap;")))
    finally:
        hosts(False)
    t.say("      다시 이은 뒤 지도 " + json.dumps(t.until("window.tourMap", 40, "지도가 오기")))


def hosts(block: bool) -> None:
    """맥에서 우리 사이트의 주소를 막았다 연다(시뮬레이터는 맥의 연결을 쓴다). 실행기에서만 한다"""
    if not os.environ.get("GITHUB_ACTIONS"):
        raise Failed("실행기에서만 막는다")
    rule = f"127.0.0.1 {SITE} # ttw-tour"
    edit = f"echo '{rule}' >> /etc/hosts" if block else "sed -i '' '/# ttw-tour/d' /etc/hosts"
    subprocess.run(["sudo", "sh", "-c", f"{edit}; dscacheutil -flushcache; killall -HUP mDNSResponder"], check=False, timeout=30 * SLOW)  # 인텔 맥에서 30초를 넘긴 때가 있었다(12/19 첫째)
    rest(1.5)


INSIDE = (("처음 켜기", first_run), ("시간표 만들기", add_courses), ("내 시간표와 공유", timetable), ("동선 탐색", explore), ("졸업 요건과 로드맵", graduation), ("친구, 테마, 정보", others), ("다크", dark), ("지워진 기록", wiped))
OUTSIDE = (("키보드", keyboard), ("알림 걸기", alerts), ("알림 오기", banner), ("위젯 놓기", widgets), ("위젯 누르기", widget_tap), ("꺼진 앱을 알림으로 열기", cold), ("공유 창", share_out), ("이미지로 추가", pick),
           ("여러 장 고르기", pick_many), ("눕히기와 뒤로 밀기", turned), ("캘린더에 넣는 길", calendar))
KOREAN = (("알림 걸기", lambda t: (t.open(), alerts(t))), ("위젯 놓기", widgets), ("위젯 누르기", widget_tap), ("공유 창", share_out), ("이미지로 추가", pick), ("캘린더에 넣는 길", calendar))  # 폰의 말이 한국어인 큰 폰에서: 시스템 창의 글


def crashes(out: Path, short: str, since: float) -> list[str]:
    """앱이나 위젯, 홈 화면(SpringBoard)과 위젯을 그리는 시스템(chronod)이 꺼졌으면 맥이 적어 둔 기록을 그림 옆에 둔다(위젯을 놓다 홈 화면이 꺼졌다, 12/18 셋째)"""
    made = [p for p in sorted(REPORTS.glob("*.ips")) if p.stat().st_mtime >= since and re.match(r"(App|Widgets|SpringBoard|chronod)\b", p.name)]
    for p in made:
        shutil.copyfile(p, out / f"{short}-{p.name}")
    return [p.name for p in made]


def visit(t: Tour, app: Path, outside: tuple, cut: bool, first: int = len(INSIDE)) -> bool:
    """폰 하나: 켜고, 앱을 깔고, 장면을 돈다. 앱이 열렸으면 참. 화면 안의 장면을 first 개 돈 다음 화면 밖을 보고, 나머지 화면 안은 그 뒤에 본다. cut 이면 사이트를 막고도 켜 본다"""
    opened, since = False, time.time()
    try:
        t.phone.boot()
        t.phone.install(app)
        if t.phone.korean:
            t.phone.speak_korean()
            t.say(f"폰의 말: {t.phone.language()}")
        t.say(f"앱이 열림: {t.open(120)}")
        opened = True
        for title, scene in INSIDE[:first]:
            t.scene(title, scene)
        if outside:
            ready = t.hand.start(t.phone)
            for _ in range(2):  # 맥이 바쁘면 손이 켜지다 죽는다(12/17 셋째). 폰을 껐다 켜고 다시. 12/18 일곱째에는 두 폰이 두 번째도 안 켜졌다
                if ready:
                    break
                t.say(f"손이 켜지지 않아({t.hand.why}) 폰을 껐다 켬")
                if t.phone.again():
                    t.say("   폰이 꺼지지 않아 시뮬레이터를 끝내고 켬")
                t.open(120)
                ready = t.hand.start(t.phone)
            t.say("손: " + ("준비됨" if ready else f"안 켜짐({t.hand.why}. 기록은 hand.txt)"))
            t.calm = True
            for title, scene in outside if ready else ():
                if t.hand.gone():  # 홈 화면이 꺼졌다 켜지면 손이 죽는다(12/18 셋째). 그대로 두면 남은 장면을 손 없이 돈다
                    t.hand.drop()
                    t.say("손이 멈춰서 다시 켬: " + ("준비됨" if t.hand.start(t.phone) else f"안 켜짐({t.hand.why})"))
                t.scene(title, scene)
            if ready:  # 손이 도는 동안 맥이 무엇에 바빴나. 12/19 에는 영상을 만드는 VTEncoderXPCService 가 손을 켤 때마다 떠서 CPU 를 150% 썼다
                try:
                    busy(t.out / f"{t.phone.short}-cpu-hand.txt")
                except (subprocess.SubprocessError, OSError):
                    pass
            t.calm = False
            t.hand.stop()
        for title, scene in INSIDE[first:]:
            t.scene(title, scene)
        if cut:
            t.scene("끊긴 채 켜기", offline, cut=True)
            t.scene("인터넷 없이 처음 켜기", lambda x: fresh_offline(x, app), cut=True)
    except (Failed, subprocess.SubprocessError, OSError) as e:
        t.say(f"이 폰을 더 보지 못함: {e}")
    finally:
        t.hand.stop()
        try:  # 폰 하나를 끄지 못해도 다음 폰은 본다(12/19 다섯째: 여기서 난 시간 초과로 둘러보기 전체가 끝났다)
            if t.phone.close():
                t.say("폰이 꺼지지 않아 시뮬레이터를 끝냄")
        except (Failed, subprocess.SubprocessError, OSError) as e:
            t.say(f"폰을 끄지 못함: {e}")
        for name in crashes(t.out, t.phone.short, since):
            t.say(f"꺼진 기록: {name}")
    return opened


def run(built: Path, out: Path) -> int:
    app = built / "Build" / "Products" / "Debug-iphonesimulator" / "App.app"
    if not (app / "public" / "js" / "tour.js").exists():
        raise SystemExit(f"시험 조각이 든 앱이 없다: {app}")
    out.mkdir(parents=True, exist_ok=True)
    subprocess.run(["defaults", "write", "com.apple.iphonesimulator", "ConnectHardwareKeyboard", "-bool", "false"], check=False)  # 화면의 키보드가 올라오게
    runtime, phones = pick_phones(json.loads(simctl("list", "-j")))
    sign = built / "signing.txt"
    summary, opened = [f"iOS {runtime.rsplit('.', 1)[-1]}, {sign.read_text(encoding='utf-8') if sign.exists() else ''}"], 0
    todo = [(i, *phone, True) for i, phone in enumerate(phones)]
    for i, short, name, kind, again in todo:
        try:
            phone = Phone(short, name, kind, runtime, korean=i == 2)
        except (Failed, subprocess.SubprocessError, OSError) as e:  # 앞 폰이 시뮬레이터를 망가뜨렸어도 다음 폰과 요약은 남긴다
            summary.append(f"{name}: 폰을 만들지 못함({e})")
            continue
        page = Page(ROOM / "page" / "job.js")
        hand = Hand(ROOM / "hand", built, out / f"{short}-hand.txt")
        t = Tour(phone, page, hand, out, minutes=(60, 20, 45)[i])  # 작은 폰은 12/18 셋째에 32분(인텔)으로 키보드를 못 봤다
        t.say(f"==== {name} ({short})" + (" 한국어" if i == 2 else ""))
        seen = visit(t, app, (OUTSIDE, OUTSIDE[:1], KOREAN)[i], cut=i == 0, first=2 if i == 2 else len(INSIDE))  # 화면 밖은 첫 폰에서 다, 작은 폰에서는 키보드만. 한국어 폰은 시간표를 만든 다음 화면 밖부터
        opened += seen
        if again and not seen:  # 막 켠 맥에서는 첫 폰이 7분이 지나도 안 켜질 때가 있다(12/18 넷째). 다른 폰을 본 뒤 새 폰으로 한 번 더
            todo.append((i, short, name, kind, False))
            summary.append(f"{name}: 열리지 않아 맨 뒤에 한 번 더")
            continue
        good = sum(1 for _, ok in t.results if ok)
        summary.append(f"{name}: 장면 {good}/{len(t.results)}, 오류 {len(page.errors) - t.cut}개" + (f"(인터넷을 끊은 장면의 {t.cut}개는 빼고)" if t.cut else ""))
        summary += [f"  - {title}: {'안 됨' if ok is False else '건너뜀'}" for title, ok in t.results if not ok]
    text = "\n".join(summary)
    print(text)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("### 아이폰 앱 둘러보기\n" + text + "\n")
    if not opened:
        print("::error::앱이 열리지 않았다(기록은 console.txt)")
    return 0 if opened else 1


def main(argv: list[str]) -> int:
    if argv[:1] == ["put"] and len(argv) == 1:
        put()
        return 0
    if argv[:1] == ["build"] and len(argv) == 2:
        build(Path(argv[1]).resolve())
        return 0
    if argv[:1] == ["run"] and len(argv) == 3:
        return run(Path(argv[1]).resolve(), Path(argv[2]).resolve())
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
