#!/usr/bin/env python3
"""Generates Gitazen's illustrations with FLUX.1 [schnell] (Apache-2.0) on Hugging Face.

Each image in scripts/art/prompts.json is generated once with a fixed seed and saved
as assets/art/<key>.webp; existing files are skipped unless --force is given, so the
run can be repeated safely. Writes assets/art/CREDITS.md (model, provider, prompt and
seed of every image) and src/content/art.generated.ts (the map the app reads).

Needs HF_TOKEN. Tries Hugging Face Inference Providers first and falls back to the
public FLUX.1-schnell Space (ZeroGPU) when no provider credit is left.
"""
import argparse
import io
import json
import os
import sys
import time

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ART = os.path.join(ROOT, 'assets', 'art')
TS = os.path.join(ROOT, 'src', 'content', 'art.generated.ts')
SPACE = 'black-forest-labs/FLUX.1-schnell'


def by_provider(client, cfg, prompt, w, h, seed):
    img = client.text_to_image(prompt, model=cfg['model'], width=w, height=h, seed=seed, num_inference_steps=4)
    return img, 'Hugging Face Inference Providers'


def by_space(state, token, prompt, w, h, seed):
    from gradio_client import Client

    if 'space' not in state:
        state['space'] = Client(SPACE, token=token) if 'token' in Client.__init__.__code__.co_varnames else Client(SPACE, hf_token=token)
    result = state['space'].predict(prompt=prompt, seed=seed, randomize_seed=False, width=w, height=h, num_inference_steps=4, api_name='/infer')
    path = result[0] if isinstance(result, (list, tuple)) else result
    if isinstance(path, dict):
        path = path.get('path') or path.get('url')
    return Image.open(path), f'Hugging Face Space {SPACE}'


def save(img: Image.Image, key: str) -> int:
    img = img.convert('RGB')
    out = os.path.join(ART, f'{key}.webp')
    img.save(out, 'WEBP', quality=80, method=6)
    return os.path.getsize(out)


def write_index(cfg, credits):
    keys = sorted(f[:-5] for f in os.listdir(ART) if f.endswith('.webp'))
    lines = [
        '// Written by scripts/art/generate.py (GitHub workflow "Gitazen · artwork").',
        '// Illustrations generated with FLUX.1 [schnell] (Apache-2.0) on Hugging Face; see assets/art/CREDITS.md.',
        '// Screens fall back to the vector motifs for any key that is missing.',
        "import type { ImageSourcePropType } from 'react-native';",
        '',
        'export const ART: Record<string, ImageSourcePropType> = {',
    ]
    lines += [f"  {k}: require('../../assets/art/{k}.webp')," for k in keys]
    lines += ['};', '', f'export const ART_COUNT = {len(keys)};', '']
    open(TS, 'w').write('\n'.join(lines))

    md = ['# Gitazen illustrations', '',
          f'Generated with [{cfg["model"]}](https://huggingface.co/{cfg["model"]}) ({cfg["license"]}) by `scripts/art/generate.py`.',
          'They are decorative illustrations, not depictions of scripture, and are labelled as AI-generated in the app (Settings → Sources & licenses).', '',
          f'Shared style: {cfg["style"]}', '', '| Image | Seed | Made with | Prompt |', '|---|---|---|---|']
    prompts = {i['key']: i for i in cfg['images']}
    for k in keys:
        c = credits.get(k, {})
        md.append(f'| {k} | {prompts.get(k, {}).get("seed", "")} | {c.get("via", "earlier run")} | {prompts.get(k, {}).get("prompt", "").replace("|", "/")} |')
    open(os.path.join(ART, 'CREDITS.md'), 'w').write('\n'.join(md) + '\n')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--only', help='comma-separated keys')
    args = ap.parse_args()

    cfg = json.load(open(os.path.join(ROOT, 'scripts', 'art', 'prompts.json')))
    os.makedirs(ART, exist_ok=True)
    token = os.environ.get('HF_TOKEN', '').strip()
    if not token:
        sys.exit('HF_TOKEN is not set. Add a Hugging Face access token as the repository secret HF_TOKEN.')

    from huggingface_hub import InferenceClient

    client = InferenceClient(provider='auto', api_key=token)
    w, h = cfg['size']
    only = set(args.only.split(',')) if args.only else None
    credits_path = os.path.join(ART, 'credits.json')
    credits = json.load(open(credits_path)) if os.path.exists(credits_path) else {}
    state, made, failed = {}, 0, []
    use_space = False
    for item in cfg['images']:
        key = item['key']
        if only and key not in only:
            continue
        if not args.force and os.path.exists(os.path.join(ART, f'{key}.webp')):
            print(f'skip {key} (exists)')
            continue
        prompt = f"{item['prompt']}. {cfg['style']}"
        img = via = None
        for attempt in range(3):
            try:
                if not use_space:
                    img, via = by_provider(client, cfg, prompt, w, h, item['seed'])
                else:
                    img, via = by_space(state, token, prompt, w, h, item['seed'])
                break
            except Exception as e:  # noqa: BLE001
                msg = str(e)
                print(f'{key}: attempt {attempt + 1} via {"space" if use_space else "providers"} failed: {msg[:300]}')
                if not use_space and any(s in msg for s in ('402', 'Payment Required', 'credits', 'exceeded', 'not supported', 'No provider')):
                    print('Inference Providers unavailable for this account; switching to the public Space')
                    use_space = True
                    continue
                time.sleep(8 * (attempt + 1))
        if img is None:
            failed.append(key)
            continue
        size = save(img, key)
        credits[key] = {'via': via, 'seed': item['seed']}
        json.dump(credits, open(credits_path, 'w'), indent=1)
        made += 1
        print(f'made {key} via {via} ({size // 1024} KB)')

    write_index(cfg, credits)
    print(f'generated {made}, failed {len(failed)}: {", ".join(failed)}')
    if failed and made == 0:
        sys.exit(1)


if __name__ == '__main__':
    main()
