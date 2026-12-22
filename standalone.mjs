import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'

const code=readFileSync('bundle/arm.js','utf8')
const styles=readFileSync('bundle/fonts.css','utf8')
const uri=(path,type)=>'data:'+type+';base64,'+readFileSync(path).toString('base64')
const notices=readFileSync('public/licenses.txt','utf8')
const html=readFileSync('index.html','utf8')
  .replace('./public/brand.woff',uri('public/brand.woff','font/woff'))
  .replace('./public/arm.svg',uri('public/arm.svg','image/svg+xml'))
  .replace('<link rel="stylesheet" href="./bundle/fonts.css">',()=>'<style>'+styles+'</style>')
  .replace('<script type="module" src="./bundle/arm.js"></script>',()=>
    '<!--\n'+notices+'\n-->\n<script type="module">'+code.replaceAll('</script','<\\/script')+'</script>')
mkdirSync('dist',{recursive:true})
writeFileSync('dist/roboarm.html',html)
