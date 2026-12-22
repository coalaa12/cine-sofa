const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({testDir:'./tests',timeout:90000,workers:1,use:{headless:true,actionTimeout:10000,viewport:{width:1440,height:900},launchOptions:{...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox',...(process.env.CS_LOOPBACK_TURN?['--allow-loopback-in-peer-connection']:[])]}}});
