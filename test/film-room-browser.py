"""Local smoke test. Requires Python Playwright and Chromium. No real team data."""
import os, subprocess, tempfile, re, shutil, base64, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

site = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as kit:
    host='http://127.0.0.1:38347'
    video=Path(tmp,'Test.webm')
    video.write_bytes(base64.b64decode((site/'public/film-demo.mjs').read_text().split("'")[1]))
    server=subprocess.Popen(['node','server.js'],cwd=site,env=dict(PATH=os.environ['PATH'],NODE_ENV='test',DATA_DIR=tmp,PORT='38347'),stdout=subprocess.PIPE)
    try:
        for line in server.stdout:
            if b'server running' in line: break
        browser=kit.chromium.launch(executable_path=os.getenv('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
        tab=browser.new_page(viewport={'width':1300,'height':920})
        tab.set_default_timeout(5000)
        errors=[]; requests=[]
        tab.on('pageerror',lambda error: errors.append(str(error)))
        tab.on('request',lambda req: requests.append(req.method+' '+req.url.split('?')[0]))
        tab.on('dialog',lambda dialog: dialog.accept())
        tab.goto(host)
        assert not any('film-room.mjs' in r for r in requests)
        click=lambda id: tab.locator('.film-holder #'+id).click()
        fill=lambda id,text:tab.locator('.film-holder #'+id).fill(text)
        field=lambda id:tab.locator('.film-holder #'+id)
        tab.locator('#filmReviewNav').click()
        expect(field('demo')).to_be_visible()
        click('demo')
        expect(field('scan')).to_be_visible()
        click('scan')
        expect(field('scan')).to_have_text('Scanned',timeout=30000)
        print(field('flagCount').inner_text(),field('readings').inner_text())
        expect(field('flags').locator('.entry').filter(has_text='Check shot and clock')).to_have_count(3)
        expect(field('nplay')).to_have_text('0 entries')
        field('file').set_input_files(video)
        expect(field('filename')).to_have_text(video.name)
        expect(field('setup')).to_have_attribute('open','')
        fill('opp','Sample')
        fill('color','White')
        fill('roster','0 1 2 3 4 5')
        fill('dnp','5')
        fill('clock','7:55')
        fill('num','5')
        click('add')
        expect(field('nplay')).to_have_text('0 entries')
        fill('num','0');fill('aux','1')
        click('add')
        expect(field('nplay')).to_have_text('1 entry')
        tab.locator('[data-tab=stats]').click()
        expect(field('boxscore')).to_contain_text('#0')
        with tab.expect_download() as csv:
            click('csv')
        assert '7:55' in csv.value.path().read_text() or '475' in csv.value.path().read_text()
        tab.locator('[data-tab=send]').click()
        fill('coverage','Sample verified segment')
        field('verified').check()
        click('export')
        assert json.loads(field('json').input_value())['plays'][0][1:7]==[1,475,'us','two','0','1']
        tab.reload()
        tab.locator('#filmReviewNav').click()
        field('choose').set_input_files(video)
        expect(field('nplay')).to_have_text('1 entry')
        expect(field('dnp')).to_have_value('5')
        # Two synthetic games, same filename, one previous review.
        tab.evaluate('''() => {
          const api = window.CourtsideCollabReview;
          api.filmScope=()=>'test-room';
          api.filmGames=async()=>({games:['A','B'].map(id=>({
            id,opponent:id,date:'2026-01-01',numbers:['0','1','2'],defaultDnp:['2'],previous:id==='A'?1:0
          }))});
          api.readFilm=async()=>({rows:[{at:4,q:1,left:471,side:'us',kind:'two',n:'1'}],note:'Resume at Hudl 0:07.'});
          window.CourtsideFilmReview.refresh();
        }''')
        game=tab.get_by_label('Film game',exact=True)
        game.select_option('A')
        field('choose').set_input_files(video)
        expect(field('nplay')).to_have_text('0 entries')
        expect(field('dnp')).to_have_value('2')
        click('continue')
        expect(field('nplay')).to_have_text('1 entry')
        expect(field('pos')).to_contain_text('0:07')
        fill('clock','7:48');fill('num','0');click('add')
        expect(field('nplay')).to_have_text('2 entries')
        fill('color','Navy')
        tab.locator('[data-tab=send]').click()
        fill('coverage','Resume at Hudl 0:08.')
        field('verified').check();click('export')
        assert len(json.loads(field('json').input_value())['plays'])==1
        game.select_option('B')
        field('choose').set_input_files(video)
        expect(field('opp')).to_have_value('B')
        expect(field('nplay')).to_have_text('0 entries')
        expect(field('archive')).to_be_hidden()
        game.select_option('A')
        field('choose').set_input_files(video)
        expect(field('nplay')).to_have_text('2 entries')
        tab.set_viewport_size({'width':390,'height':850})
        assert tab.evaluate("document.documentElement.scrollWidth <= innerWidth"),'overflow on mobile'
        assert not any(r.startswith(('POST','PUT','PATCH')) for r in requests)
        assert not errors,errors
        print('Local video, demo detection, scoring, DNP, CSV, JSON, reload and mobile checks passed.')
    finally:
        if 'tab' in locals():
            print('Page errors:',errors)
            if os.getenv('FILM_TEST_CAPTURE'): tab.screenshot(path=os.getenv('FILM_TEST_CAPTURE'))
        server.terminate();server.wait()
