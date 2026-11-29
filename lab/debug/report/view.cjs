// Electron mínimo (verificação local do relatório): abre a página, captura em claro/escuro e em largura de celular e lista erros do console.
//   npx electron lab/debug/report/view.cjs <página.html> <pasta de saída>
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');
const file = process.argv.find((a) => a.endsWith('.html'));
const out = process.argv[process.argv.length - 1];
const log = (s) => fs.appendFileSync(path.join(out, 'log.txt'), s + '\n');
log('início ' + file);
// sem isto o Electron começa a fechar quando a primeira janela é destruída, e a segunda trava
app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  log('pronto');
  const errs = [];
  const shoot = async (w, scheme, name) => {
    nativeTheme.themeSource = scheme;
    const win = new BrowserWindow({ width: w, height: 900, show: true, x: 0, y: 0 });
    log('janela ' + name);
    win.webContents.on('render-process-gone', () => errs.push(name + ': crash'));
    win.webContents.on('console-message', (e, lv, msg) => {
      const L = e && typeof e === 'object' && e.level !== undefined ? e.level : lv;
      const M = e && typeof e === 'object' && e.message !== undefined ? e.message : msg;
      if (L === 'error' || L === 3) errs.push(name + ': ' + M);
    });
    await Promise.race([win.loadFile(file).catch((e) => errs.push(name + ': ' + e.message)), new Promise((r) => setTimeout(r, 8000))]);
    log('carregou ' + name);
    await new Promise((r) => setTimeout(r, 1500));
    const sw = await win.webContents.executeJavaScript('document.documentElement.scrollWidth > document.documentElement.clientWidth + 1');
    if (sw) errs.push(name + ': rolagem horizontal');
    const h = await win.webContents.executeJavaScript('document.documentElement.scrollHeight');
    let i = 0;
    for (let y = 0; y < h && i < 12; y += 900, i++) {
      await win.webContents.executeJavaScript('window.scrollTo(0, ' + y + ')');
      await new Promise((r) => setTimeout(r, 250));
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(out, name + '-' + String(i).padStart(2, '0') + '.png'), img.toPNG());
    }
    log(name + ': ' + i + ' capturas, altura ' + h);
    win.destroy();
  };
  try {
    await shoot(1200, 'light', 'claro');
    await shoot(1200, 'dark', 'escuro');
    await shoot(400, 'light', 'celular');
  } catch (e) { errs.push('falha: ' + e.message); }
  log('ERROS: ' + (errs.length ? errs.join(' | ') : 'nenhum'));
  app.quit();
});
