const fs = require('fs');
const fetch = global.fetch || require('node-fetch');

(async ()=>{
  try {
    const imgPath = 'C:/Users/SRUJAN KUMAR B/Documents/inventory_system/dataset/arduino_augmented/arduino nano clone/aug_0036.jpg';
    const b = fs.readFileSync(imgPath).toString('base64');
    const payload = { component_name: 'Arduino Nano', image_base64: 'data:image/jpeg;base64,' + b };

    const res = await fetch('http://localhost:3000/api/components/authenticate-return', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeout: 120000
    });

    const json = await res.json();
    console.log(JSON.stringify(json, null, 2));
  } catch (e) {
    console.error('ERROR:', e && e.message ? e.message : e);
    process.exit(1);
  }
})();
