import {defineConfig} from 'vite'

export default defineConfig({
  publicDir:false,
  base:'./',
  plugins:[{
    name:'serve-sources',
    apply:'serve',
    transformIndexHtml:{
      order:'pre',
      handler:html=>html.replace('<link rel="stylesheet" href="./bundle/fonts.css">','')
        .replace('./bundle/arm.js','/src/main.js')
    }
  }],
  build:{
    outDir:'bundle',
    assetsInlineLimit:1e6,
    modulePreload:false,
    chunkSizeWarningLimit:550,
    rolldownOptions:{
      input:'src/main.js',
      output:{codeSplitting:false,entryFileNames:'arm.js',assetFileNames:'fonts[extname]'}
    }
  }
})
