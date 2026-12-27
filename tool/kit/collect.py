"""Builds the Ujaas kit into ./out (see .github/workflows/ujaas-kit.yml)."""
import glob, json, os, re, shutil, subprocess, sys, tarfile, time, traceback, urllib.request, xml.etree.ElementTree as ET
import numpy as np
import onnx, onnxruntime as ort

OUT, TMP = 'out', 'tmp'
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
FAILED = []

def get(url, name):
    p = os.path.join(TMP, name)
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'ujaas-kit/1.0'})
            with urllib.request.urlopen(req, timeout=180) as r, open(p, 'wb') as f: shutil.copyfileobj(r, f)
            print('got', name, os.path.getsize(p), flush=True); return p
        except Exception as e:
            print('retry', url, e); time.sleep(4)
    raise RuntimeError('could not fetch ' + url)

def step(f):
    print('==', f.__name__, flush=True)
    try: f()
    except Exception: traceback.print_exc(file=sys.stdout); FAILED.append(f.__name__)

def session(p):
    o = ort.SessionOptions(); o.log_severity_level = 3
    return ort.InferenceSession(p, o, providers=['CPUExecutionProvider'])

def describe(p):
    s = session(p); print('  ', os.path.basename(p), os.path.getsize(p))
    for i in s.get_inputs(): print('     in ', i.name, i.shape, i.type)
    for i in s.get_outputs(): print('     out', i.name, i.shape, i.type)
    return s

def half(src, dst, tol=0.03):
    """Stores weights as fp16 with float32 inputs/outputs; keeps the original if results drift."""
    from onnxconverter_common import float16
    try:
        m = float16.convert_float_to_float16(onnx.load(src), keep_io_types=True)
        onnx.save(m, dst); a, b = session(src), session(dst); r = np.random.default_rng(1)
        f = {i.name: r.random([d if isinstance(d, int) else 1 for d in i.shape]).astype(np.float32) for i in a.get_inputs()}
        d = max(float(np.abs(x - y).mean() / (np.abs(x).mean() + 1e-6)) for x, y in zip(a.run(None, f), b.run(None, f)))
        print('fp16', os.path.basename(dst), 'relative drift', d)
        if d < tol: return describe(dst)
    except Exception as e: print('fp16 failed for', src, repr(e)[:400])
    shutil.copy(src, dst); return describe(dst)

def slim(src, dst):
    """Stores big weights as fp16 and widens them on load, so the maths stays float32."""
    from onnx import TensorProto, helper, numpy_helper
    m = onnx.load(src); g = m.graph; casts = []
    for i, t in enumerate(list(g.initializer)):
        if t.data_type != TensorProto.FLOAT: continue
        a = numpy_helper.to_array(t)
        if a.size < 512 or np.abs(a).max() > 6e4: continue
        h = numpy_helper.from_array(a.astype(np.float16), t.name + '_h'); g.initializer.remove(t); g.initializer.append(h)
        casts.append(helper.make_node('Cast', [h.name], [t.name], to=TensorProto.FLOAT, name=f'widen_{i}'))
        for v in list(g.input):
            if v.name == t.name: g.input.remove(v)
    nodes = casts + list(g.node); del g.node[:]; g.node.extend(nodes); onnx.save(m, dst); return describe(dst)

HF = 'https://huggingface.co/%s/resolve/main/%s'

@step
def subject():  # IS-Net general use (DIS, Apache-2.0); picks the smallest version that still matches the original
    from PIL import Image
    p = get('https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx', 'isnet.onnx')
    X = [np.asarray(Image.open(get(f'https://picsum.photos/id/{i}/1200/800.jpg', f's{i}.jpg')).convert('RGB').resize((1024, 1024)), np.float32).transpose(2, 0, 1)[None] / 255 - .5 for i in (1062, 64, 1025)]
    def run(m):
        s = session(m); out = []
        for x in X:
            y = s.run([s.get_outputs()[0].name], {s.get_inputs()[0].name: x})[0][0, 0]; out.append((y - y.min()) / (y.max() - y.min()))
        return out
    ref = run(p); a = f'{OUT}/subject.onnx'; slim(p, a)
    print('subject', os.path.getsize(a), 'mean difference', max(float(np.abs(x - y).mean()) for x, y in zip(ref, run(a))))

@step
def scene():  # PP-MobileSeg base, ADE20K classes (Apache-2.0)
    slim(get(HF % ('srom5/pp-mobileseg-base-ade20k-onnx', 'pp-mobileseg-base.onnx'), 'scene.onnx'), f'{OUT}/scene.onnx')

@step
def objects():  # SlimSAM-77 (Apache-2.0)
    for n, o in (('vision_encoder_quantized', 'object_encoder'), ('prompt_encoder_mask_decoder_quantized', 'object_decoder')):
        shutil.copy(get(HF % ('Xenova/slimsam-77-uniform', f'onnx/{n}.onnx'), o + '.onnx'), f'{OUT}/{o}.onnx'); describe(f'{OUT}/{o}.onnx')

@step
def depth():  # Depth Anything V2 small (Apache-2.0)
    shutil.copy(get(HF % ('onnx-community/depth-anything-v2-small', 'onnx/model_quantized.onnx'), 'depth.onnx'), f'{OUT}/depth.onnx'); describe(f'{OUT}/depth.onnx')

@step
def remove():  # MI-GAN (MIT)
    slim(get(HF % ('andraniksargsyan/migan', 'migan_pipeline_v2.onnx'), 'migan_pipeline.onnx'), f'{OUT}/remove.onnx')

@step
def upscale():  # realesr-general-x4v3 (BSD-3)
    shutil.copy(get(HF % ('CoderViking/realesr-general-x4v3-onnx', 'realesr-general-x4v3.onnx'), 'upscale.onnx'), f'{OUT}/upscale.onnx'); describe(f'{OUT}/upscale.onnx')

@step
def people():  # MediaPipe selfie multiclass (Apache-2.0)
    tfl = get(HF % ('yolain/selfie_multiclass_256x256', 'selfie_multiclass_256x256.tflite'), 'people.tflite')
    subprocess.run([sys.executable, '-m', 'tf2onnx.convert', '--tflite', tfl, '--output', f'{TMP}/people.onnx', '--opset', '15'], check=True)
    half(f'{TMP}/people.onnx', f'{OUT}/people.onnx')

@step
def denoise():  # FFDNet colour (KAIR, MIT)
    import torch, torch.nn as nn
    class FFDNet(nn.Module):
        def __init__(self, nc=96, nb=12):
            super().__init__()
            L = [nn.Conv2d(13, nc, 3, padding=1), nn.ReLU()]
            for _ in range(nb - 2): L += [nn.Conv2d(nc, nc, 3, padding=1), nn.ReLU()]
            self.model = nn.Sequential(*L, nn.Conv2d(nc, 12, 3, padding=1))
        def forward(self, x, sigma):
            y = nn.functional.pixel_unshuffle(x, 2); m = sigma.view(1, 1, 1, 1).expand(1, 1, y.shape[2], y.shape[3])
            return nn.functional.pixel_shuffle(self.model(torch.cat((y, m), 1)), 2)
    net = FFDNet(); sd = torch.load(get('https://github.com/cszn/KAIR/releases/download/v1.0/ffdnet_color.pth', 'ffdnet.pth'), map_location='cpu')
    print({k: tuple(v.shape) for k, v in list(sd.items())[:4]}); net.load_state_dict(sd, strict=True); net.eval()
    torch.onnx.export(net, (torch.rand(1, 3, 64, 64), torch.tensor([0.1])), f'{OUT}/denoise.onnx', input_names=['image', 'sigma'],
                      output_names=['output'], opset_version=17, dynamic_axes={'image': {2: 'h', 3: 'w'}, 'output': {2: 'h', 3: 'w'}})
    describe(f'{OUT}/denoise.onnx')

@step
def libraw():
    subprocess.run(['git', 'clone', '-q', '--depth', '1', '-b', '0.21.4', 'https://github.com/LibRaw/LibRaw', f'{TMP}/LibRaw'], check=True)
    with tarfile.open(f'{OUT}/libraw-0.21.4.tar.gz', 'w:gz') as t:
        for d in ('src', 'internal', 'libraw', 'COPYRIGHT', 'LICENSE.LGPL', 'LICENSE.CDDL'): t.add(f'{TMP}/LibRaw/{d}', arcname=f'libraw/{d}')

@step
def lenses():  # Lensfun database (CC BY-SA 3.0) -> compact JSON
    subprocess.run(['git', 'clone', '-q', '--depth', '1', 'https://github.com/lensfun/lensfun', f'{TMP}/lensfun'], check=True)
    cams, out = [], []
    def text(e, tag):
        for c in e.findall(tag):
            if c.get('lang') is None: return (c.text or '').strip()
        c = e.find(tag); return (c.text or '').strip() if c is not None else ''
    for f in sorted(glob.glob(f'{TMP}/lensfun/data/db/*.xml')):
        root = ET.parse(f).getroot()
        for c in root.findall('camera'): cams.append([text(c, 'maker'), text(c, 'model'), text(c, 'mount'), float(text(c, 'cropfactor') or 1)])
        for l in root.findall('lens'):
            cal = l.find('calibration')
            if cal is None: continue
            d, v, t = [], {}, []
            for x in cal:
                g = lambda k, z=0.0: float(x.get(k, z))
                if x.tag == 'distortion' and x.get('model') == 'ptlens': d.append([g('focal'), g('a'), g('b'), g('c')])
                elif x.tag == 'distortion' and x.get('model') == 'poly3': d.append([g('focal'), 0.0, g('k1'), 0.0])
                elif x.tag == 'vignetting' and x.get('model') == 'pa': v[(g('focal'), g('aperture'))] = [g('focal'), g('aperture'), round(g('k1'), 5), round(g('k2'), 5), round(g('k3'), 5)]
            if d or v: out.append({'k': text(l, 'maker'), 'm': text(l, 'model'), 'c': float(text(l, 'cropfactor') or 1), 't': [(m.text or '').strip() for m in l.findall('mount')], 'd': d, 'v': list(v.values())})
    json.dump({'cameras': cams, 'lenses': out}, open(f'{OUT}/lenses.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print('cameras', len(cams), 'lenses', len(out), os.path.getsize(f'{OUT}/lenses.json'))

@step
def fonts():  # Anek Latin (Ek Type, OFL)
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    var = get('https://github.com/google/fonts/raw/main/ofl/aneklatin/AnekLatin%5Bwdth%2Cwght%5D.ttf', 'anek.ttf')
    for w, n in ((400, 'Regular'), (500, 'Medium'), (600, 'SemiBold'), (700, 'Bold')):
        f = instancer.instantiateVariableFont(TTFont(var), {'wght': w, 'wdth': 100}); print(n, sorted({x.FeatureTag for x in f['GSUB'].table.FeatureList.FeatureRecord})); f.save(f'{OUT}/AnekLatin-{n}.ttf')
    shutil.copy(get('https://github.com/google/fonts/raw/main/ofl/aneklatin/OFL.txt', 'OFL.txt'), f'{OUT}/OFL-AnekLatin.txt')

@step
def icons():  # Tabler icons (MIT)
    b = 'https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@3.30.0/dist/'
    shutil.copy(get(b + 'fonts/tabler-icons.ttf', 'tabler.ttf'), f'{OUT}/tabler-icons.ttf')
    css = open(get(b + 'tabler-icons.css', 'tabler.css')).read()
    m = dict(re.findall(r'\.ti-([a-z0-9-]+):before\s*\{\s*content:\s*"\\([0-9a-f]+)"', css)); print('icons', len(m)); json.dump(m, open(f'{OUT}/tabler-icons.json', 'w'))

@step
def photos():  # only used to check the build
    os.makedirs(f'{TMP}/photos', exist_ok=True)
    for i in (1015, 1011, 1027, 1003, 1074, 164, 1025, 338, 64, 1062, 429, 1036):
        try: shutil.move(get(f'https://picsum.photos/id/{i}/3000/2000.jpg', f'p{i}.jpg'), f'{TMP}/photos/p{i}.jpg')
        except Exception as e: print(e)
    try: shutil.move(get('https://github.com/letmaik/rawpy/raw/main/test/iss030e122639.NEF', 'iss.nef'), f'{TMP}/photos/iss.nef')
    except Exception as e: print(e)
    with tarfile.open(f'{OUT}/test-photos.tar.gz', 'w:gz') as t: t.add(f'{TMP}/photos', arcname='photos')

print('FAILED:', FAILED or 'none'); sys.exit(1 if FAILED else 0)
