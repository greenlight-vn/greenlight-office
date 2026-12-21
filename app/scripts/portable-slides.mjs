import {readFileSync,writeFileSync} from 'node:fs';
const read = path => readFileSync(path, 'utf8');
const bundle = read('node_modules/pptxgenjs/dist/pptxgen.bundle.js');
const code = read('slides/editor.js').replace(/^import .+;$/gm,'');
const licenses = ['pptxgenjs','jszip'].map(name => read('node_modules/'+name+'/LICENSE'+(name==='jszip'?'.markdown':'')).replaceAll('*/','* /')).join('\n');
const html = read('slides/index.html').replace('<script type="module" src="./editor.js"></script>', () =>
  '<script>/*'+licenses+'*/\n'+bundle+'\n</script><script type="module">'+code+'</script>');
writeFileSync(process.argv[2] || 'GreenLight-Presentation.html',html);
