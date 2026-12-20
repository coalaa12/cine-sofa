module.exports={ci:{collect:{
  startServerCommand:'node server.js',startServerReadyPattern:'Cine Sofá rodando',
  url:['http://localhost:3000/'],numberOfRuns:1,
  settings:{chromeFlags:'--no-sandbox --disable-dev-shm-usage'}
},upload:{target:'filesystem',outputDir:'./lighthouse-report'}}};
