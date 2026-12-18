#!/usr/bin/env python3
"""
Builds the content sheet (Excel .xlsx) from the current data/*.json files.
Run once to create the sheet that becomes the source of truth, then upload
it to Google Drive and open it with Google Sheets (see README → "Content sheet").

    python3 tools/make-sheet.py [OUTPUT.xlsx] [--csv DIR]

--csv DIR also writes Problems.csv and Topics.csv (the same files Google
Sheets publishes), which the tests use.

Needs: pip install openpyxl
"""
import csv, json, os, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
LANG_NAMES = {'en': 'English', 'te': 'Telugu', 'kn': 'Kannada', 'ta': 'Tamil', 'hi': 'Hindi'}

PROBLEM_COLS = [
    # header, width, note shown in the header comment row
    ('ID', 11, '(help row) FAQ_ + number. Same ID on every language row of a problem. Never change it.'),
    ('Language', 11, 'English row first. Add a row per language later for translations.'),
    ('Show on site', 9, 'Yes / No. "No" hides the problem (never delete rows). English row only.'),
    ('Most common', 9, '1, 2, 3… shows it under "Most common problems" in that order. Empty = no. English row only.'),
    ('Topic', 22, 'Pick from the list (Topics tab). English row only.'),
    ('Plain title', 34, 'Short, simple title teachers will understand.'),
    ('Original heading', 34, 'Heading from the FAQ document (optional).'),
    ('Problem', 44, 'What the teacher sees or experiences.'),
    ('More details', 30, 'Optional extra explanation.'),
    ('Message on screen', 30, 'Exact error message, in English. English row only.'),
    ('Fix heading', 26, 'Optional heading above the steps.'),
    ('Steps', 60, 'One step per line (Alt+Enter / Ctrl+Enter for a new line). Start a line with "-" for a sub-point.'),
    ('Extra steps heading', 26, 'Optional, e.g. "If the problem continues:"'),
    ('Extra steps', 40, 'One per line, like Steps.'),
    ('Video link', 30, 'https://… (Drive link shared with "Anyone with the link"). English row only.'),
    ('Video name', 20, 'Name of the video.'),
    ('Guide link', 30, 'https://… link to a guide document. English row only.'),
    ('Guide name', 20, 'Name of the guide.'),
    ('Screenshot links', 34, 'One picture link per line (Drive link shared with "Anyone with the link"). English row only.'),
    ('Screenshot captions', 34, 'One caption per line, same order as the links. Translate on language rows.'),
    ('Step pictures', 30, 'Optional. One per line: step number, colon, link. e.g. 3: https://…'),
    ('Notes', 30, 'For the team only. Not shown on the site.'),
]
ICONS = ['microphone', 'alert', 'user-plus', 'monitor', 'wifi']

HOW_TO = [
    ('AXL Help Center — content sheet', 'title'),
    ('This sheet is the source of the Help Center. Whatever is in it appears on the website automatically, usually within 5 minutes.', ''),
    ('', ''),
    ('Add a new problem', 'h'),
    ('1. Go to the Problems tab and add a new row at the bottom.', ''),
    ('2. ID: the next free number, e.g. FAQ_012. Language: English. Show on site: Yes.', ''),
    ('3. Pick the Topic, then fill in Plain title, Problem and Steps (one step per line). Everything else is optional.', ''),
    ('4. Wait about 5 minutes and open the website. The problem appears in every language, in English, until it is translated.', ''),
    ('', ''),
    ('Translate a problem (later, separate step)', 'h'),
    ('1. Add a row with the same ID and Language = Telugu / Kannada / Tamil / Hindi.', ''),
    ('2. Translate only the text columns: Plain title, Original heading, Problem, More details, Fix heading, Steps, Extra steps, Screenshot captions.', ''),
    ('3. Keep the same number of steps as English. Keep button names, technical words and error messages in English.', ''),
    ('4. Empty cells show the English text, so a half-done translation is fine.', ''),
    ('', ''),
    ('Change or hide a problem', 'h'),
    ('Edit the cells. To take a problem off the site, set Show on site = No. Please do not delete rows.', ''),
    ('', ''),
    ('Pictures and videos', 'h'),
    ('Upload to Google Drive, click Share → General access → "Anyone with the link", copy the link and paste it in the sheet.', ''),
    ('', ''),
    ('Topics', 'h'),
    ('The Topics tab lists the groups shown on the site. Add a row for a new topic (Topic ID: one short word, never change it later).', ''),
    ('Icon: microphone, alert, user-plus, monitor or wifi.', ''),
    ('', ''),
    ('Check your changes', 'h'),
    ('Open the website address followed by #/sheet-check — it lists any row that could not be shown and why.', ''),
    ('', ''),
    ('Rules', 'h'),
    ('Use only real, tested resolutions. Do not change the meaning of existing steps. Do not remove problems (hide them instead).', ''),
]


def load(p):
    with open(os.path.join(ROOT, p), encoding='utf-8') as fh:
        return json.load(fh)


def steps_text(steps):
    out = []
    for s in steps or []:
        if isinstance(s, str):
            out.append(s)
        else:
            out.append(s.get('text', ''))
            out.extend('- ' + x for x in s.get('substeps', []))
    return '\n'.join(out)


def faq_row(f, lang, en_f, common):
    """One Problems row. Translation rows only carry translatable text."""
    is_en = lang == 'en'
    ref = {r['type']: r for r in (f.get('references') or [])} if is_en else {}
    add = f.get('additional_steps') or {}
    images = f.get('images') or []
    row = {
        'ID': f['faq_id'],
        'Language': LANG_NAMES[lang],
        'Show on site': 'Yes' if is_en else '',
        'Most common': (common.index(f['faq_id']) + 1) if is_en and f['faq_id'] in common else '',
        'Topic': '' ,
        'Plain title': f.get('simple_title', ''),
        'Original heading': f.get('question', ''),
        'Problem': f.get('issue', ''),
        'More details': f.get('description', ''),
        'Message on screen': f.get('error_message', '') if is_en else '',
        'Fix heading': f.get('resolution_title', ''),
        'Steps': steps_text(f.get('resolution')),
        'Extra steps heading': add.get('title', ''),
        'Extra steps': steps_text(add.get('steps')),
        'Video link': ref.get('video', {}).get('url', ''),
        'Video name': ref.get('video', {}).get('label', ''),
        'Guide link': ref.get('document', {}).get('url', ''),
        'Guide name': ref.get('document', {}).get('label', ''),
        'Screenshot links': '\n'.join(i['src'] for i in images) if is_en else '',
        'Screenshot captions': '\n'.join(i.get('caption', '') for i in images),
        'Step pictures': '\n'.join(f'{n}: {v["src"]}' + (f' | {v["caption"]}' if v.get('caption') else '')
                                   for n, v in sorted((f.get('step_images') or {}).items(), key=lambda kv: int(kv[0]))) if is_en else '',
        'Notes': '',
    }
    return row


def main():
    args = sys.argv[1:]
    csv_dir = None
    if '--csv' in args:
        i = args.index('--csv'); csv_dir = args[i + 1]; del args[i:i + 2]
    out = args[0] if args else os.path.join(ROOT, '..', 'AXL-FAQ-content-sheet.xlsx')

    config = load('data/config.json')
    langs = [l['code'] for l in config['languages']]
    files = {c: load(f'data/{c}.json') for c in langs}
    en = files['en']
    common = config.get('frequently_accessed', [])
    cat_name = {cid: v.get('name', cid) for cid, v in en['categories'].items()}

    # ---- Problems rows: each problem's English row followed by its translations
    problems = []
    for ef in en['faqs']:
        r = faq_row(ef, 'en', ef, common)
        r['Topic'] = cat_name.get(ef['category'], ef['category'])
        problems.append(r)
        for c in langs:
            if c == 'en':
                continue
            tf = next((x for x in files[c].get('faqs', []) if x['faq_id'] == ef['faq_id']), None)
            if tf:
                problems.append(faq_row(tf, c, ef, common))

    # ---- Topics rows
    topic_head = ['Topic ID', 'Icon']
    for c in langs:
        topic_head += [f'Name ({LANG_NAMES[c]})', f'Description ({LANG_NAMES[c]})']
    topics = []
    for cat in config['categories']:
        icon = os.path.splitext(os.path.basename(cat.get('icon', '')))[0]
        row = [cat['id'], icon if icon in ICONS else cat.get('icon', '')]
        for c in langs:
            v = (files[c].get('categories') or {}).get(cat['id'], {})
            row += [v.get('name', ''), v.get('description', '')]
        topics.append(row)

    head = [c[0] for c in PROBLEM_COLS]

    if csv_dir:
        os.makedirs(csv_dir, exist_ok=True)
        with open(os.path.join(csv_dir, 'Problems.csv'), 'w', newline='', encoding='utf-8') as fh:
            w = csv.writer(fh); w.writerow(head); w.writerow([c[2] for c in PROBLEM_COLS])
            for r in problems: w.writerow([r[h] for h in head])
        with open(os.path.join(csv_dir, 'Topics.csv'), 'w', newline='', encoding='utf-8') as fh:
            w = csv.writer(fh); w.writerow(topic_head); w.writerows(topics)

    # ---- Workbook
    wb = Workbook()
    navy = PatternFill('solid', fgColor='1F3A68')
    pale = PatternFill('solid', fgColor='EEF3FA')
    yellow = PatternFill('solid', fgColor='FFF4CC')
    white_bold = Font(bold=True, color='FFFFFF')
    thin = Side(style='thin', color='C9D3E3')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    wrap = Alignment(wrap_text=True, vertical='top')

    ws = wb.active
    ws.title = 'How to use'
    ws.column_dimensions['A'].width = 120
    for i, (txt, kind) in enumerate(HOW_TO, start=1):
        c = ws.cell(row=i, column=1, value=txt)
        c.alignment = Alignment(wrap_text=True, vertical='top')
        if kind == 'title':
            c.font = Font(bold=True, size=16, color='1F3A68')
        elif kind == 'h':
            c.font = Font(bold=True, size=13, color='1F3A68')

    # Problems
    ps = wb.create_sheet('Problems')
    for j, (h, w, note) in enumerate(PROBLEM_COLS, start=1):
        c = ps.cell(row=1, column=j, value=h)
        c.font = white_bold; c.fill = navy; c.alignment = wrap; c.border = border
        n = ps.cell(row=2, column=j, value=note)
        n.font = Font(italic=True, size=9, color='5A6B85'); n.fill = yellow; n.alignment = wrap; n.border = border
        ps.column_dimensions[get_column_letter(j)].width = w
    # Row 2 is a help row: the site skips rows whose ID starts with "(" or "#".
    ps.row_dimensions[2].height = 75
    for i, r in enumerate(problems, start=3):
        for j, h in enumerate(head, start=1):
            c = ps.cell(row=i, column=j, value=r[h] if r[h] != '' else None)
            c.alignment = wrap; c.border = border
            if r['Language'] == 'English':
                c.fill = pale
        if r['Language'] == 'English':
            ps.cell(row=i, column=1).font = Font(bold=True)
    ps.freeze_panes = 'C3'
    last = 1000
    dv_lang = DataValidation(type='list', formula1='"' + ','.join(LANG_NAMES[c] for c in langs) + '"', allow_blank=True)
    dv_show = DataValidation(type='list', formula1='"Yes,No"', allow_blank=True)
    dv_topic = DataValidation(type='list', formula1="=Topics!$C$2:$C$100", allow_blank=True)
    for dv, col in ((dv_lang, 'B'), (dv_show, 'C'), (dv_topic, 'E')):
        ps.add_data_validation(dv); dv.add(f'{col}3:{col}{last}')

    ts = wb.create_sheet('Topics')
    for j, h in enumerate(topic_head, start=1):
        c = ts.cell(row=1, column=j, value=h)
        c.font = white_bold; c.fill = navy; c.alignment = wrap; c.border = border
        ts.column_dimensions[get_column_letter(j)].width = 14 if j <= 2 else 30
    for i, row in enumerate(topics, start=2):
        for j, v in enumerate(row, start=1):
            c = ts.cell(row=i, column=j, value=v or None); c.alignment = wrap; c.border = border
    ts.freeze_panes = 'C2'
    dv_icon = DataValidation(type='list', formula1='"' + ','.join(ICONS) + '"', allow_blank=True)
    ts.add_data_validation(dv_icon); dv_icon.add('B2:B100')

    wb.active = 1
    wb.save(out)
    print(f'Wrote {out}: {len(problems)} problem rows ({len(en["faqs"])} problems), {len(topics)} topics')
    if csv_dir:
        print(f'Wrote {csv_dir}/Problems.csv and Topics.csv')


if __name__ == '__main__':
    main()
