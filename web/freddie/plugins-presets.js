import { Service } from '@freddie/cordis';

export class PagePresets {
  static inject = ['agentPresets'];

  constructor(ctx, config) {
    this.ctx = ctx;
    this.config = config;
  }

  async* [Service.init]() {
    for (const preset of this.config.presets) yield await this.ctx.agentPresets.register(preset);
  }
}
