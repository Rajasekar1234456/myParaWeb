const fs = require("fs");
const path = require("path");
const JavaScriptObfuscator = require("javascript-obfuscator");

// Example: obfuscate built JS files in dist
const distPath = path.join(process.cwd(), "dist/assets");

fs.readdirSync(distPath).forEach(file => {
  if (file.endsWith(".js")) {
    const filePath = path.join(distPath, file);
    const code = fs.readFileSync(filePath, "utf8");

    const obfuscated = JavaScriptObfuscator.obfuscate(code, {
      compact: true,
      stringArray: true,
      stringArrayThreshold: 1,
    });

    fs.writeFileSync(filePath, obfuscated.getObfuscatedCode(), "utf8");
    //console.log(`Obfuscated: ${file}`);
  }
});
