// Lecture des codes par la caméra : BarcodeDetector si possible, sinon ZXing (chargé au 1er scan).

const FORMATS = ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code'];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let lecteur = null;

async function lecteurNatif() {
  if (!('BarcodeDetector' in globalThis)) return null;
  try {
    const connus = await BarcodeDetector.getSupportedFormats();
    if (!FORMATS.every((f) => connus.includes(f))) return null;
    const d = new BarcodeDetector({ formats: FORMATS });
    return async (video) => {
      const [r] = await d.detect(video);
      return r ? { code: r.rawValue, sur: r.format === 'qr_code' } : null;
    };
  } catch { return null; }
}

const chargerZXing = () => new Promise((ok, ko) => {
  if (globalThis.ZXing) return ok(globalThis.ZXing);
  const s = document.createElement('script');
  s.src = new URL('../vendor/zxing.min.js', import.meta.url).href;
  s.onload = () => ok(globalThis.ZXing);
  s.onerror = () => { s.remove(); ko(new Error('ZXing introuvable')); };
  document.head.append(s);
});

async function lecteurZXing() {
  const Z = await chargerZXing();
  const F = Z.BarcodeFormat;
  const reglages = new Map([
    [Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.CODE_128, F.CODE_39, F.QR_CODE]],
    [Z.DecodeHintType.TRY_HARDER, true],
  ]);
  const lire = new Z.MultiFormatReader();
  lire.setHints(reglages);
  const toile = document.createElement('canvas');
  const ctx = toile.getContext('2d', { willReadFrequently: true });
  return async (source) => {
    const l = source.videoWidth || source.width, h = source.videoHeight || source.height;
    if (!l || !h) return null;
    const echelle = Math.min(1, 1280 / Math.max(l, h));
    toile.width = Math.round(l * echelle);
    toile.height = Math.round(h * echelle);
    ctx.drawImage(source, 0, 0, toile.width, toile.height);
    try {
      const image = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(toile)));
      const r = lire.decodeWithState(image);
      return { code: r.getText(), sur: r.getBarcodeFormat() === F.QR_CODE };
    } catch { return null; } // rien de lisible sur cette image
    finally { lire.reset(); }
  };
}

/** Lit une image ou une vidéo. Renvoie { code, sur } ou null. */
export async function lireImage(source) {
  lecteur ??= (await lecteurNatif()) ?? (await lecteurZXing());
  return lecteur(source);
}

export function messageCamera(e) {
  if (!navigator.mediaDevices?.getUserMedia) return 'La caméra n’est pas disponible ici. Utilisez « Sans code ».';
  if (e?.name === 'NotAllowedError') return 'Caméra bloquée. Autorisez-la dans les réglages du téléphone, ou utilisez « Sans code ».';
  if (e?.name === 'NotFoundError') return 'Aucune caméra trouvée. Utilisez « Sans code ».';
  return 'La caméra ne démarre pas. Fermez les autres applis qui l’utilisent, ou touchez « Sans code ».';
}

const NETTETE = { focusMode: 'continuous' };

/** Le téléphone laisse-t-il commander le flash ? Certains ne le disent qu'un instant après le démarrage. */
export async function lampePossible(piste, signal) {
  for (let i = 0; i < 10 && !signal.aborted && piste.getCapabilities; i++) {
    if (piste.getCapabilities().torch) return true;
    await pause(150);
  }
  return false;
}
/** Renvoie false si le téléphone refuse. La lampe s'éteint seule quand la caméra s'arrête. */
export const allumerLampe = (piste, allumee) =>
  piste.applyConstraints({ advanced: [NETTETE, { torch: allumee }] }).then(() => true, () => false);

/**
 * Démarre la caméra et appelle surCode(code) UNE seule fois.
 * Tout s'arrête dès que « signal » est interrompu.
 */
export async function scanner(video, signal, surCode) {
  const flux = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  const arreter = () => { flux.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  if (signal.aborted) { arreter(); return null; }
  signal.addEventListener('abort', arreter, { once: true });
  const piste = flux.getVideoTracks()[0];
  piste.applyConstraints?.({ advanced: [NETTETE] }).catch(() => {});
  video.srcObject = flux;
  video.play().catch(() => {}); // sans attendre : la boucle vérifie elle-même que l’image arrive

  (async () => {
    let precedent = null;
    while (!signal.aborted) {
      let r = null;
      if (video.readyState >= 2) { try { r = await lireImage(video); } catch (e) { console.warn(e); await pause(500); } }
      if (signal.aborted) return;
      const code = r?.code?.trim();
      // Un code-barres doit être lu deux fois pareil : évite les mauvaises lectures.
      if (code && (r.sur || code === precedent)) {
        arreter();
        navigator.vibrate?.(60);
        surCode(code);
        return;
      }
      if (code) precedent = code;
      await pause(60);
    }
  })();
  return piste;
}
