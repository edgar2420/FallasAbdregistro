import { Component, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../api';
import { LIMITES } from '../limites';
import { Adjunto } from '../modelos';
import { fechaCorta, tamano } from '../util';

const MAX_BYTES = LIMITES.adjunto.mb * 1024 * 1024;
const LADO_MAX = 2000;
const CATEGORIAS = ['Eléctrica', 'Electrónica', 'Mecánica', 'Ficha técnica', 'Otra'];
const ETIQUETAS: Record<string, string> = {
  Eléctrica: 'Eléctrico',
  Electrónica: 'Electrónico',
  Mecánica: 'Mecánico',
  'Ficha técnica': 'Ficha técnica',
  Otra: 'Otros',
};

function leer(archivo: Blob): Promise<string> {
  return new Promise((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => mal(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(archivo);
  });
}

async function prepararArchivo(archivo: File): Promise<string> {
  if (archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name)) {
    if (archivo.size > MAX_BYTES) throw new Error(`${archivo.name} supera el máximo de ${LIMITES.adjunto.mb} MB`);
    return leer(archivo);
  }
  if (!archivo.type.startsWith('image/')) throw new Error(`${archivo.name}: sólo se aceptan fotos o PDF`);
  let imagen: ImageBitmap;
  try {
    imagen = await createImageBitmap(archivo);
  } catch {
    throw new Error(`${archivo.name}: formato de imagen no soportado (usa JPG, PNG o WEBP)`);
  }
  const escala = Math.min(1, LADO_MAX / Math.max(imagen.width, imagen.height));
  if (escala === 1 && archivo.size <= 1.5 * 1024 * 1024 && /jpeg|png|webp/.test(archivo.type)) {
    imagen.close();
    return leer(archivo);
  }
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  lienzo.getContext('2d')!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  return lienzo.toDataURL('image/jpeg', 0.85);
}

@Component({
  selector: 'app-galeria',
  imports: [FormsModule],
  template: `
    <div class="galeria-barra">
      @if (conPestanas()) {
        <div class="filtro-texto" role="tablist" aria-label="Categorías">
          @for (c of pestanasVisibles(); track c) {
            <button type="button" role="tab" [class.activa]="pestana() === c" [attr.aria-selected]="pestana() === c"
                    (click)="pestana.set(c)">
              {{ etiqueta(c) }}@if (conteos()[c]) {<span>{{ conteos()[c] }}</span>}
            </button>
          }
        </div>
      }
      <span class="galeria-cupo" [class.lleno]="lleno()" [title]="'Máximo ' + maximo() + ' archivos'">
        {{ adjuntos().length }} / {{ maximo() }}
      </span>
    </div>

    @if (error) {
      <p class="form-error" role="alert">{{ error }}</p>
    }

    <div class="miniaturas">
      @for (a of visibles(); track a.id) {
        <div class="mini" [class.mini-destino]="destinoArrastre === a.id"
             (dragover)="sobreFoto($event, a)" (dragleave)="destinoArrastre = null" (drop)="soltar($event, a)">
          <button type="button" class="mini-btn" [title]="titulo(a)" [attr.aria-label]="'Ver ' + titulo(a)" (click)="abrir(a)">
            @if (a.mime === 'application/pdf') {
              <span class="mini-pdf">PDF</span>
            } @else {
              <img [src]="api.urlMiniatura(a.id)" [alt]="titulo(a)" loading="lazy" decoding="async" draggable="false">
            }
          </button>
          @if (puedeGestionar() && pestana() === 'Todas' && a.mime.startsWith('image/')) {
            <div class="row-actions mini-orden">
              <span class="mini-arrastre" draggable="true" title="Arrastrar para mover"
                    (dragstart)="iniciarArrastre($event, a)" (dragend)="limpiarArrastre()">⠿</span>
              <button type="button" aria-label="Mover foto antes" title="Mover antes"
                      [disabled]="moviendo || !puedeMover(a.id, -1)" (click)="mover(a, 'arriba')">←</button>
              <button type="button" aria-label="Mover foto después" title="Mover después"
                      [disabled]="moviendo || !puedeMover(a.id, 1)" (click)="mover(a, 'abajo')">→</button>
            </div>
          }
          @if (puedeGestionar()) {
            <button type="button" class="mini-quitar" title="Quitar" [attr.aria-label]="'Quitar ' + titulo(a)"
                    (click)="borrar(a)">
              <svg class="icon" aria-hidden="true"><use href="#i-close"></use></svg>
            </button>
          }
        </div>
      }
      @if (puedeSubir()) {
        <label class="mini mini-agregar" [class.deshabilitado]="subiendo || lleno()" [class.lleno]="lleno() && !subiendo"
               [title]="lleno() ? 'Se alcanzó el máximo de ' + maximo() + ' archivos' : 'Agregar a ' + etiqueta(destino())">
          @if (subiendo) {
            <span>Subiendo…</span>
          } @else {
            <svg class="icon" aria-hidden="true"><use href="#i-plus"></use></svg>
            <span>{{ lleno() ? 'Lleno' : etiqueta(destino()) }}</span>
          }
          <input type="file" hidden multiple [disabled]="subiendo || lleno()"
                 [accept]="formatos()" (change)="subir($event)">
        </label>
      } @else if (!visibles().length) {
        <p class="sin-fotos">Sin fotos ni documentos{{ pestana() === 'Todas' ? '' : ' en ' + etiqueta(pestana()) }}.</p>
      }
    </div>

    @if (abierta; as a) {
      <div class="lightbox" role="dialog" aria-modal="true" [attr.aria-label]="titulo(a)" (click)="abierta = null">
        <div class="lightbox-body" (click)="$event.stopPropagation()">
          <img [src]="api.urlArchivo(a.id)" [alt]="titulo(a)" decoding="async">
          <div class="lightbox-info">
            @if (puedeGestionar()) {
              <input class="lightbox-desc" aria-label="Descripción" placeholder="Agregar descripción…"
                     [maxlength]="L.descripcion" [ngModel]="a.descripcion" (change)="describir(a, $any($event.target).value)">
            } @else {
              <strong>{{ a.descripcion || a.nombre_original || 'Sin descripción' }}</strong>
            }
            <small class="subline">
              {{ etiqueta(a.categoria) }}{{ a.falla_codigo ? ' · ' + a.falla_codigo : '' }} ·
              {{ fecha(a.creado_en) }} · {{ peso(a.bytes) }}
            </small>
            <div class="row-actions">
              @if (puedeGestionar()) {
                <button type="button" class="danger" (click)="borrar(a)">Quitar</button>
              }
              <button type="button" (click)="abierta = null">Cerrar</button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class Galeria {
  protected readonly api = inject(Api);

  readonly adjuntos = input<Adjunto[]>([]);
  readonly maquinaId = input<number | null>(null);
  readonly fallaId = input<number | null>(null);
  readonly categoriaInicial = input('Otra');
  readonly soloLectura = input(false);
  readonly soloFotos = input(false);
  readonly soloDocumentos = input(false);
  readonly conPestanas = input(true);
  readonly maximo = input<number>(LIMITES.adjunto.por_maquina);
  readonly cambio = output<void>();

  readonly L = LIMITES.adjunto;
  readonly pestana = signal('Todas');
  abierta: Adjunto | null = null;
  subiendo = false;
  moviendo = false;
  fotoArrastrada: Adjunto | null = null;
  destinoArrastre: number | null = null;
  error = '';

  readonly fecha = fechaCorta;
  readonly peso = tamano;

  // Derivados memoizados: se recalculan sólo cuando cambian los adjuntos o la pestaña,
  // no en cada ciclo de detección de cambios.
  readonly puedeGestionar = computed(() => !this.soloLectura() && this.api.esAdmin());
  readonly puedeSubir = computed(
    () => this.puedeGestionar() && (!this.soloDocumentos() || this.pestana() !== 'Todas'),
  );
  readonly conteos = computed(() => {
    const n: Record<string, number> = { Todas: this.adjuntos().length };
    for (const a of this.adjuntos()) n[a.categoria] = (n[a.categoria] ?? 0) + 1;
    return n;
  });
  readonly pestanasVisibles = computed(() => [
    'Todas',
    ...CATEGORIAS.filter((c) => this.puedeGestionar() || this.conteos()[c]),
  ]);
  readonly visibles = computed(() => {
    const todos = this.adjuntos();
    const p = this.pestana();
    return p === 'Todas' ? todos : todos.filter((a) => a.categoria === p);
  });
  /** Posición de cada foto entre las fotos (para habilitar mover arriba/abajo). */
  private readonly posicionFoto = computed(() => {
    const fotos = this.adjuntos().filter((a) => a.mime.startsWith('image/'));
    return { total: fotos.length, indice: new Map(fotos.map((a, i) => [a.id, i])) };
  });
  readonly formatos = computed(() => {
    const fotos = 'image/jpeg,image/png,image/webp';
    const documentos = '.pdf,application/pdf';
    if (this.soloFotos()) return fotos;
    return this.soloDocumentos() ? documentos : fotos + ',' + documentos;
  });
  readonly destino = computed(() => (this.pestana() === 'Todas' ? this.categoriaInicial() : this.pestana()));
  readonly lleno = computed(() => this.adjuntos().length >= this.maximo());

  puedeMover(id: number, paso: number) {
    const { total, indice } = this.posicionFoto();
    const destino = (indice.get(id) ?? -2) + paso;
    return destino >= 0 && destino < total;
  }

  iniciarArrastre(evento: DragEvent, foto: Adjunto) {
    if (this.moviendo || !evento.dataTransfer) {
      evento.preventDefault();
      return;
    }
    this.fotoArrastrada = foto;
    evento.dataTransfer.effectAllowed = 'move';
    evento.dataTransfer.setData('text/plain', String(foto.id));
  }

  sobreFoto(evento: DragEvent, foto: Adjunto) {
    if (!this.fotoArrastrada || this.fotoArrastrada.id === foto.id || !foto.mime.startsWith('image/')) return;
    evento.preventDefault();
    if (evento.dataTransfer) evento.dataTransfer.dropEffect = 'move';
    this.destinoArrastre = foto.id;
  }

  limpiarArrastre() {
    this.fotoArrastrada = null;
    this.destinoArrastre = null;
  }

  soltar(evento: DragEvent, destino: Adjunto) {
    const foto = this.fotoArrastrada;
    if (!foto || this.destinoArrastre !== destino.id) return;
    evento.preventDefault();
    this.limpiarArrastre();
    void this.guardarOrden(foto, { destino_id: destino.id });
  }

  mover(a: Adjunto, direccion: 'arriba' | 'abajo') {
    return this.guardarOrden(a, { direccion });
  }

  private async guardarOrden(a: Adjunto, orden: { direccion: 'arriba' | 'abajo' } | { destino_id: number }) {
    this.moviendo = true;
    this.error = '';
    try {
      await this.api.patch(`/adjuntos/${a.id}/orden`, orden);
      this.cambio.emit();
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo mover la foto');
    } finally {
      this.moviendo = false;
    }
  }

  etiqueta(c: string) {
    return ETIQUETAS[c] ?? c;
  }

  titulo(a: Adjunto) {
    return a.descripcion || a.nombre_original || `${this.etiqueta(a.categoria)} · ${fechaCorta(a.creado_en)}`;
  }

  @HostListener('document:keydown.escape')
  cerrar() {
    this.abierta = null;
  }

  async abrir(a: Adjunto) {
    if (a.mime.startsWith('image/')) {
      this.abierta = a;
      return;
    }
    const ventana = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await this.api.blob(`/adjuntos/${a.id}/archivo`));
      if (ventana) ventana.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e: unknown) {
      ventana?.close();
      this.error = Api.mensaje(e, 'No se pudo abrir el documento');
    }
  }

  async subir(evento: Event) {
    const campo = evento.target as HTMLInputElement;
    const archivos = Array.from(campo.files ?? []);
    campo.value = '';
    if (!archivos.length) return;
    const libres = this.maximo() - this.adjuntos().length;
    if (archivos.length > libres) {
      this.error = `Sólo puedes agregar ${libres} archivo${libres === 1 ? '' : 's'} más (máximo ${this.maximo()}).`;
      return;
    }
    this.subiendo = true;
    this.error = '';
    const categoria = this.destino();
    try {
      for (const archivo of archivos) {
        await this.api.post('/adjuntos', {
          maquina_id: this.maquinaId(),
          falla_id: this.fallaId(),
          categoria,
          nombre: archivo.name,
          datos: await prepararArchivo(archivo),
        });
      }
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo subir el archivo');
    } finally {
      this.subiendo = false;
      this.cambio.emit();
    }
  }

  async describir(a: Adjunto, descripcion: string) {
    try {
      await this.api.patch(`/adjuntos/${a.id}`, { descripcion });
      a.descripcion = descripcion.trim() || null;
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo guardar la descripción');
    }
  }

  async borrar(a: Adjunto) {
    const que = a.mime === 'application/pdf' ? 'este documento' : 'esta foto';
    if (!confirm(`¿Quitar ${que}${a.descripcion ? ` («${a.descripcion}»)` : ''}? No se puede deshacer.`)) return;
    try {
      await this.api.delete(`/adjuntos/${a.id}`);
      this.abierta = null;
      this.cambio.emit();
    } catch (e: unknown) {
      this.error = Api.mensaje(e, 'No se pudo borrar el archivo');
    }
  }
}
