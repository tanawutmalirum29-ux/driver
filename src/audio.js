// All sound is synthesized locally after the player enables audio.
export class CarAudio {
  constructor() {
    this.enabled = false;
    this.nextTick = 0;
    this.nextReverse = 0;
  }
  async enable(value) {
    this.enabled = value;
    if (!value) {
      if (this.volume)
        this.volume.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      return;
    }
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) {
      this.enabled = false;
      return;
    }
    if (!this.ctx) {
      this.ctx = new Audio();
      this.volume = this.ctx.createGain();
      this.volume.gain.value = 0;
      this.volume.connect(this.ctx.destination);
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = "lowpass";
      this.filter.frequency.value = 190;
      this.hum = this.ctx.createOscillator();
      this.hum.type = "sawtooth";
      this.hum.frequency.value = 27;
      this.hum.connect(this.filter);
      this.filter.connect(this.volume);
      this.hum.start();
    }
    await this.ctx.resume();
  }
  beep(hz, length, amount = 0.035) {
    if (!this.enabled || !this.ctx || this.ctx.state !== "running") return;
    const at = this.ctx.currentTime,
      osc = this.ctx.createOscillator(),
      gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(amount, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + length + 0.015);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
  update(car, running) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const audible = this.enabled && car.engine && running;
    this.volume.gain.setTargetAtTime(
      audible ? 0.029 + car.gas * 0.015 : 0,
      now,
      0.06,
    );
    if (!this.enabled || !running) return;
    this.hum.frequency.setTargetAtTime(Math.max(24, car.rpm / 30), now, 0.055);
    this.filter.frequency.setTargetAtTime(
      145 + car.gas * 190 + car.kmh * 2,
      now,
      0.07,
    );
    if ((car.signal || car.hazards) && now >= this.nextTick) {
      this.beep(700, 0.034, 0.021);
      this.nextTick = now + 0.68;
    }
    if (car.engine && car.gear === "R" && now >= this.nextReverse) {
      this.beep(790, 0.15, 0.02);
      this.nextReverse = now + 1.08;
    }
  }
}
