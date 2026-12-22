import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = "http://localhost:3000";
const browser = await chromium.launch({ headless: true });
await mkdir("qa-screenshots", { recursive: true });
const pageData = { slug: "bunniesch", displayName: "BunniesCH", donationAccountName: "BunniesCH Tip", minAmount: 20, goalAmount: 5000, theme: { mobileBackgroundColor: "#e7f2fa" } };
const qr = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
try {
  for (const [name, width, height] of [["desktop",1440,900],["wide",1920,1080],["laptop",1024,768],["tablet",768,1024],["mobile",390,844],["small-mobile",320,640]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    let created = false;
    let polls = 0;
    await page.route("**/api/**", async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      const headers = { "access-control-allow-origin": base, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,authorization", "access-control-allow-methods": "GET,POST,OPTIONS" };
      if (req.method() === "OPTIONS") return route.fulfill({status: 204, headers});
      let json;
      if (path === "/api/page/bunniesch") json = pageData;
      else if (path === "/api/donations/rank/bunniesch") json = Array.from({length:10},(_,i)=>({donorName: i===0?"VeryLongDonorNameForLayoutTest":"Donor "+(i+1),amount:1000-i,count:1,anonymous:false}));
      else if (path === "/api/donate" && req.method() === "POST") {
        const body = req.postDataJSON();
        assert.equal(body.pageSlug, "bunniesch");
        assert.equal(body.amount, 100);
        assert.equal(body.provider, "STRIPE");
        assert.equal(body.anonymous, true);
        assert.equal(body.donorName, "Anonymous");
        created = true;
        json = { amount: 100, paymentProvider: "STRIPE", transactionRef: "MOCK-BUNNY-TEST", qrDataUrl: qr, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now()+600000).toISOString() };
      } else if (path === "/api/donations/status/MOCK-BUNNY-TEST") {
        json = { status: ++polls > 1 ? "PAID" : "PENDING" };
      } else return route.fulfill({status:404,headers,json:{message:"mock only"}});
      return route.fulfill({status:200,headers,json});
    });
    await page.goto(base + "/");
    await page.getByRole("heading", { name: "BunniesCH Tip" }).waitFor();
    assert.ok(page.url().endsWith("/bunniesch-tip"));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), true, name + " overflow");
    await page.getByRole("heading",{name:"VeryLongDonorNameForLayoutTest"}).waitFor();
    async function verifyLayout(stage) {
      assert.equal(await page.getByText("เข้าสู่ระบบสำหรับเจ้าของช่อง",{exact:true}).count(),0);
      const issues = await page.evaluate(() => {
        const failures=[];
        const cards=[...document.querySelectorAll(".bct-hero > *")];
        for(const card of cards) {
          const r=card.getBoundingClientRect(); if(r.left<0||r.right>innerWidth+1)failures.push("card overflow");
          for(const child of card.querySelectorAll("button,input,textarea,.bct-qr-image,.bct-rank-actions")) {
            const b=child.getBoundingClientRect(); if(b.width>0&&(b.left<r.left-1||b.right>r.right+1))failures.push("child overflow "+child.className);
          }
        }
        if(document.documentElement.scrollWidth>innerWidth+1)failures.push("document overflow");
        return failures;
      });
      assert.deepEqual(issues,[],name+" "+stage);
    }
    await verifyLayout("form");
    await page.screenshot({ path: "qa-screenshots/"+name+".png", fullPage:true });
    await page.locator('input[name="amount"]').fill("100");
    await page.getByRole("button", {name:"แสดงเป็น Anonymous"}).click();
    await page.locator('input[name="donorEmail"]').fill("qa@example.invalid");
    await page.locator('textarea[name="message"]').fill("Bunny test");
    await page.getByRole("button",{name:"ดำเนินการต่อ",exact:true}).click();
    await page.getByRole("heading",{name:"ตรวจสอบรายการ"}).waitFor();
    await verifyLayout("review");
    await page.getByRole("button",{name:"ยืนยัน",exact:true}).click();
    await page.getByRole("heading",{name:"สำเร็จ",exact:true}).waitFor({timeout:20000});
    assert.equal(created,true);
    await verifyLayout("success");
    await page.goto(base+"/bunniesch");
    await page.getByRole("heading",{name:"BunniesCH Tip"}).waitFor();
    await context.close();
    console.log(name + " donation flow passed (mock only)");
  }
} finally { await browser.close(); }
