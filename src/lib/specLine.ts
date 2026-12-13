// 出题提示词里每行的考点规格。mock 的解析与自检都依赖这个格式，三处必须同源。
// 只做字符串拼接、不引入任何运行时依赖，方便 Node 侧自检直接复用。
import type { QSpec } from './ai';

export function specLines(specs: QSpec[]): string {
  return specs
    .map(
      (x) =>
        `- pointId=${x.point.id}｜${x.point.chapter}｜${x.point.title}｜出 ${x.count} 题｜题型从 [${x.types.join(',')}] 里选${x.count > 1 ? '（尽量不同）' : '一种'}${x.level ? '｜难度=' + x.level : ''}｜摘要：${x.point.summary}`,
    )
    .join('\n');
}
