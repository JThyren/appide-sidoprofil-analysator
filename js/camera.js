// Guidad fotografering: kamerabild med ram, vattenpass och självutlösare.
const $ = (id) => document.getElementById(id);

export const cameraPossible = () => !!navigator.mediaDevices?.getUserMedia;

// Tyngdkraftens riktning ger telefonens lutning. Roll räknas modulo 90°, så samma kod
// fungerar i stående och liggande läge och på iOS, där tecknen är omvända.
function levelFrom(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return null;
  const roll = ((((Math.atan2(a.x, a.y) * 180) / Math.PI + 45) % 90) + 90) % 90 - 45;
  const tilt = (Math.atan2(a.z, Math.hypot(a.x, a.y)) * 180) / Math.PI;
  return { roll, tilt };
}

// shots: [{ dir, title }] i den ordning bilderna tas. dir vänder ramen åt samma håll som näsan.
// Löser ut med [{ canvas, levelKnown }], en per tagen bild. Kortare än shots om användaren stänger.
export async function openCamera(shots) {
  const dlg = $('camera'), video = $('cam-video'), bubble = $('cam-bubble'), msg = $('cam-msg'), count = $('cam-count');
  let motionOk = true;
  try { if (typeof DeviceMotionEvent?.requestPermission === 'function') motionOk = (await DeviceMotionEvent.requestPermission()) === 'granted'; } catch { motionOk = false; }

  let stream, facing = 'environment', audio;
  const start = async () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 2560 }, height: { ideal: 1920 } } });
    video.srcObject = stream; await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0], cap = track.getCapabilities?.() || {}, z = $('cam-zoom');
    z.hidden = !(cap.zoom && cap.zoom.max >= 2);
    z.replaceChildren(...(z.hidden ? [] : [1, 2, 3].filter((v) => v >= cap.zoom.min && v <= cap.zoom.max)).map((v) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = `${v}×`; b.dataset.zoom = v;
      b.onclick = () => { track.applyConstraints({ advanced: [{ zoom: v }] }).catch(() => {}); for (const o of z.children) o.setAttribute('aria-pressed', o === b); };
      return b;
    }));
    z.querySelector('[data-zoom="2"]')?.click();
  };
  await start(); // kastar vidare om kameran nekas

  const beep = (f, t = 0.09) => {
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), v = audio.createGain();
      o.frequency.value = f; v.gain.value = 0.15; o.connect(v).connect(audio.destination); o.start(); o.stop(audio.currentTime + t);
    } catch { /* ljudet är bara en hjälp */ }
  };

  let lvl = null, seen = 0;
  const onMotion = (e) => {
    const n = levelFrom(e); if (!n) return; seen++;
    lvl = lvl ? { roll: lvl.roll * 0.8 + n.roll * 0.2, tilt: lvl.tilt * 0.8 + n.tilt * 0.2 } : n;
    const ok = Math.abs(lvl.roll) < 1.5 && Math.abs(lvl.tilt) < 4;
    // Den rörliga linjen visar den verkliga horisonten.
    bubble.style.transform = `rotate(${lvl.roll}deg)`;
    dlg.classList.toggle('level', ok);
    msg.textContent = ok ? 'Telefonen är i våg' : Math.abs(lvl.roll) >= 1.5 ? `Vrid telefonen ${Math.abs(lvl.roll).toFixed(0)}° tills linjen är vågrät` : 'Håll telefonen lodrätt, inte lutad uppåt eller nedåt';
  };
  $('cam-level').hidden = !motionOk;
  if (motionOk) {
    addEventListener('devicemotion', onMotion);
    setTimeout(() => { if (!seen) { $('cam-level').hidden = true; msg.textContent = 'Vattenpasset är inte tillgängligt här. Rikta ramen efter något lodrätt, till exempel en dörrkarm.'; } }, 1200);
  }
  msg.textContent = motionOk ? '' : 'Vattenpasset är avstängt. Rikta ramen efter något lodrätt, till exempel en dörrkarm.';
  const taken = [], aim = () => {
    const s = shots[taken.length];
    dlg.classList.toggle('left', s.dir < 0);
    $('cam-side').textContent = s.title; $('cam-side').hidden = !s.title;
  };
  aim(); dlg.classList.remove('level'); dlg.showModal();

  return new Promise((resolve) => {
    let timer = null, busy = false;
    const done = () => {
      clearInterval(timer); removeEventListener('devicemotion', onMotion);
      stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; audio?.close?.();
      dlg.onclose = null; if (dlg.open) dlg.close(); count.textContent = ''; resolve(taken);
    };
    const shoot = () => {
      busy = true;
      const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0); beep(1320, 0.2);
      const levelKnown = !!lvl && Math.abs(lvl.roll) < 1.5;
      taken.push({ canvas: c, levelKnown });
      // Kort paus, så att ett dubbeltryck inte tar nästa sida av misstag.
      if (taken.length < shots.length) { aim(); setTimeout(() => { busy = false; }, 900); } else setTimeout(done, 180);
    };
    const run = (secs) => {
      if (busy) return;
      clearInterval(timer);
      if (!secs) return shoot();
      let n = secs; count.textContent = n; beep(660);
      timer = setInterval(() => {
        n--; count.textContent = n || '';
        if (n > 0) beep(n <= 3 ? 880 : 660); else { clearInterval(timer); shoot(); }
      }, 1000);
    };
    $('cam-shoot').onclick = () => run(0);
    $('cam-timer').onclick = () => run(10);
    $('cam-flip').onclick = async () => { facing = facing === 'environment' ? 'user' : 'environment'; await start().catch(() => {}); };
    $('cam-close').onclick = done;
    dlg.onclose = done;
  });
}
