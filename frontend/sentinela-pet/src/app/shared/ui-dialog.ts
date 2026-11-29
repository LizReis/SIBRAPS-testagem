import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

@Directive({ selector: 'dialog[appDialog]' })
export class UiDialog {
  readonly acionador = input<HTMLElement | null>(null, { alias: 'appDialog' });

  constructor() {
    const dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    let opener: HTMLElement | null = null;
    afterNextRender(() => {
      if (!dialog.isConnected || dialog.open) return;
      const active = dialog.ownerDocument.activeElement;
      opener = this.acionador() ?? (active instanceof HTMLElement ? active : null);
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.open = true;
    });
    destroy.onDestroy(() => {
      if (dialog.open && typeof dialog.close === 'function') dialog.close();
      setTimeout(() => { if (opener?.isConnected) opener.focus({ preventScroll: true }); });
    });
  }
}
