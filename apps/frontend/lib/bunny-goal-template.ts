export const defaultGoalHtml = `<div class="bunny-cafe-goal">
  <div class="bunny-goal-title">{{goalTitle}}</div>
  <div class="bunny-goal-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="{{progressPercent}}">
    <div class="bunny-goal-fill" style="width:{{progressPercent}}%"></div>
    <div class="bunny-goal-values">
      <span class="bunny-goal-amount">{{currentAmountBaht}} / {{targetAmountBaht}}</span>
      <span class="bunny-goal-percent">{{progressPercent}}%</span>
    </div>
  </div>
</div>`;

export const defaultGoalCss = `.bunny-cafe-goal {
  position: relative;
  width: min(960px, 90vw);
  aspect-ratio: 3 / 1;
  container-type: inline-size;
  background: url("/assets/bunny-cafe-goal-frame.webp") center / 100% 100% no-repeat;
  color: #fff;
  font-family: "Noto Sans Thai", "Arial", sans-serif;
  font-weight: 900;
  text-shadow: 0 2px 0 #13234f, 0 -1px 0 #13234f, 2px 0 0 #13234f, -2px 0 0 #13234f, 0 0 5px #13234f;
  line-height: 1.15;
  box-sizing: border-box;
}
.bunny-goal-title {
  position: absolute; left: 33%; right: 31%; top: 30%; height: 9.5%;
  display: flex; justify-content: center; align-items: center;
  font-size: 3.05cqw; white-space: nowrap; overflow: hidden;
}
.bunny-goal-track {
  position: absolute; left: 18.9%; right: 11.6%; top: 49.3%; height: 17.1%;
  border-radius: 999px; overflow: hidden;
}
.bunny-goal-fill {
  position: absolute; inset: 0 auto 0 0; max-width: 100%;
  border-radius: 999px;
  background:
    repeating-linear-gradient(42deg, transparent 0 29px, #ffffff19 30px 58px, transparent 59px 86px),
    repeating-linear-gradient(138deg, #2068b91c 0 40px, #f3feff40 41px 80px),
    linear-gradient(180deg, #c4fbff 0%, #73e8ff 22%, #32a6e8 53%, #73ddff 96%);
  box-shadow: inset 0 2px 4px #e0fdff, inset 0 -3px 5px #3a90d7, 0 0 8px #74e1ff;
}
.bunny-goal-values {
  position: absolute; inset: 0; display: grid;
  grid-template-columns: minmax(0, 1fr) 23%; align-items: center;
  gap: 1%; padding: 0 2%; text-align: center; white-space: nowrap;
  font-size: 3.15cqw; box-sizing: border-box; font-variant-numeric: tabular-nums;
}
.bunny-goal-amount { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.bunny-goal-percent { text-align: right; }`;

export const defaultGoalJs = `const bar = root.querySelector(".bunny-goal-fill");
if (bar) {
  const next = Number("{{progressPercent}}");
  const before = Number(root.dataset.goalProgress ?? 0);
  if (next !== before) {
    bar.animate([{width: before + "%"}, {width: next + "%"}], { duration: 650, easing: "ease-out", fill: "both" });
  }
  root.dataset.goalProgress = String(next);
}`;

// Migrate the original bundled template at read time without changing goal amounts, dates, or stored custom templates.
export function resolveGoalTemplate(html?: string, css?: string, js?: string) {
  const oldDefault = html?.includes('class="tiphouse-goal"') && html.includes('class="goal-track"') && html.includes('{{progressPercent}}');
  if (!html?.trim() || oldDefault) return { html: defaultGoalHtml, css: defaultGoalCss, js: defaultGoalJs };
  return { html, css: css ?? "", js: js ?? "" };
}
