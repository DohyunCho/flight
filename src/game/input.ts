export class Input {
  keys: Record<string, boolean> = {};

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  attach() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  detach() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }

  down(code: string): boolean {
    return !!this.keys[code];
  }

  pitch(): number {
    let v = 0;
    if (this.down('KeyW') || this.down('ArrowUp')) v -= 1;
    if (this.down('KeyS') || this.down('ArrowDown')) v += 1;
    return v;
  }

  roll(): number {
    let v = 0;
    if (this.down('KeyA') || this.down('ArrowLeft')) v += 1;
    if (this.down('KeyD') || this.down('ArrowRight')) v -= 1;
    return v;
  }

  yaw(): number {
    let v = 0;
    if (this.down('KeyQ')) v += 1;
    if (this.down('KeyE')) v -= 1;
    return v;
  }
}