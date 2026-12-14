// 统一的本机朗读工具：浏览器 speechSynthesis，在 macOS 上调用系统语音。
// 两个关键点：
// 1) getVoices() 是异步加载的，首次调用可能返回空数组，必须等 voiceschanged；
// 2) 不能像以前那样 find() 取第一个中文语音——那会选中较生硬的 Eddy/Tingting。

export const SAMPLE_TEXT =
  '你好，这是一段朗读测试。阅读复述的关键，是先抓住信息的顺序，再把它说成自己的话。';

export function getChineseVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!('speechSynthesis' in window)) return Promise.resolve([]);
  const read = () => window.speechSynthesis.getVoices().filter((v) => /^zh/i.test(v.lang));
  const first = read();
  if (first.length) return Promise.resolve(first);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener('voiceschanged', finish);
      resolve(read());
    };
    window.speechSynthesis.addEventListener('voiceschanged', finish);
    window.setTimeout(finish, 2500); // 某些环境不触发 voiceschanged，兜底超时
  });
}

// 朗读任务令牌：取消或重新开始时，让上一次排队的句子全部失效。
let speakToken = 0;

function splitForSpeech(text: string, maxLen = 160): string[] {
  const pieces: string[] = [];
  let current = '';
  for (const char of text) {
    current += char;
    if (/[。！？!?；;]/.test(char) && current.length >= 40) {
      pieces.push(current);
      current = '';
    } else if (current.length >= maxLen) {
      pieces.push(current);
      current = '';
    }
  }
  if (current.trim()) pieces.push(current);
  return pieces.length ? pieces : [text];
}

export function speak(
  text: string,
  options: { voice?: string; rate?: number; onEnd?: () => void; onError?: (message: string) => void } = {}
): boolean {
  if (!('speechSynthesis' in window)) {
    options.onError?.('当前浏览器不支持语音朗读。');
    return false;
  }

  const token = ++speakToken;
  const run = async () => {
    // 等语音列表加载完再指定 voice；首次进入设置/练习时常常还没加载好。
    const voices = await getChineseVoices();
    if (token !== speakToken) return;

    // Chrome 的一个老问题：cancel() 后立刻 speak() 会被吞掉，留一点间隔。
    window.speechSynthesis.cancel();
    await new Promise((resolve) => window.setTimeout(resolve, 90));
    if (token !== speakToken) return;

    const chunks = splitForSpeech(text);
    let index = 0;
    const speakNext = () => {
      if (token !== speakToken) return;
      if (index >= chunks.length) {
        options.onEnd?.();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunks[index++]);
      utterance.lang = 'zh-CN';
      utterance.rate = options.rate && options.rate > 0 ? options.rate : 1;
      if (options.voice) {
        const matched =
          voices.find((v) => v.name === options.voice) ||
          window.speechSynthesis.getVoices().find((v) => v.name === options.voice);
        if (matched) utterance.voice = matched;
      }
      utterance.onend = () => window.setTimeout(speakNext, 25);
      utterance.onerror = (event) => {
        // 主动取消或切换时触发的 interrupted/canceled 不算失败。
        if (event.error === 'interrupted' || event.error === 'canceled') return;
        if (token === speakToken) options.onError?.('朗读失败，请在设置里换一个语音再试。');
      };
      window.speechSynthesis.speak(utterance);
    };
    speakNext();
  };

  run().catch(() => options.onError?.('朗读启动失败，请重试。'));
  return true;
}

export function stopSpeaking() {
  speakToken += 1;
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}
