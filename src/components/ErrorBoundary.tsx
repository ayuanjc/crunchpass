// 兜底错误边界：任何页面渲染异常都只让这一块报错，不再整页白屏
import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** 变化时自动重置错误状态（例如切换路由/切换课程） */
  resetKey?: string;
}

interface State {
  msg: string;
  stack?: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { msg: '' };

  static getDerivedStateFromError(e: unknown): State {
    const err = e as Error;
    return { msg: err?.message || String(e), stack: err?.stack };
  }

  componentDidCatch(e: unknown, info: ErrorInfo) {
    console.error('页面渲染出错：', e, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.msg) this.setState({ msg: '' });
  }

  render() {
    if (!this.state.msg) return this.props.children;
    return (
      <div className="page">
        <div className="alert">
          <b>这个页面出错了，但你的课程数据没有丢。</b>
          <div className="small" style={{ marginTop: 8 }}>{this.state.msg}</div>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" onClick={() => this.setState({ msg: '' })}>重试</button>
          <a className="btn ghost" href="#/">回到我的课程</a>
          <button
            className="btn ghost"
            onClick={() => {
              try {
                localStorage.removeItem('zhishe.seen');
              } catch { /* 忽略 */ }
              location.reload();
            }}
          >
            重置引导并刷新
          </button>
        </div>
        <p className="muted small" style={{ marginTop: 12 }}>
          如果反复出现，可以在「我的课程」里先把课程导出成备份文件，再新建一门课。
        </p>
      </div>
    );
  }
}
