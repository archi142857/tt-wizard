// tests/test_inapp.py 가 부른다: 앱 안 브라우저 가려내기(web/js/inapp.js, update276). 표준 입력으로 [{ ua, standalone?, native? }] 를 받아 답을 JSON 으로 찍는다
import { readFileSync } from "node:fs";
import { inAppBrowser } from "../web/js/inapp.js";

const out = JSON.parse(readFileSync(0, "utf8")).map(({ ua, standalone, native }) => {
  Object.defineProperty(globalThis, "navigator", { value: ua === null ? undefined : { userAgent: ua, standalone }, configurable: true, writable: true });
  globalThis.Capacitor = native ? { isNativePlatform: () => true } : native === false ? { isNativePlatform: () => false } : undefined;
  return inAppBrowser();
});
console.log(JSON.stringify(out));
