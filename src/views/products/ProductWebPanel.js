import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Col,
  CustomInput,
  FormGroup,
  Input,
  Label,
  Progress,
  Row,
  Spinner,
} from "reactstrap";
import {
  getProductWeb,
  saveProductWeb,
  uploadProductWebImage,
  updateProductWebImagesOrder,
  deleteProductWebImage,
} from "services/productWebService";
import { getColors } from "services/colorService";
import ConfirmModal from "components/ConfirmModal/ConfirmModal";
import { showError, showSuccess, showWarning } from "utils/notificationHelper";

const DEPARTMENTS = [
  { value: "DAMAS", label: "Dama" },
  { value: "CABALLEROS", label: "Caballero" },
  { value: "NINOS", label: "Niños" },
];

const SECTIONS = [
  "billeteras",
  "bolsos",
  "cinchos",
  "cosmetiqueras",
  "monederos",
  "maletines",
  "accesorios",
  "portachequeras",
  "tarjeteros",
];

const GENERAL = "general";
const MAX_SORT_ORDER = 100000;
const MAX_UPLOAD_BYTES = 950 * 1024;
const LARGE_MAX_SIDE = 1600;
const THUMB_MAX_SIDE = 450;

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const textOrNull = (text) => {
  const trimmed = (text || "").trim();
  return trimmed === "" ? null : trimmed;
};
const groupKeyOf = (image) => (image.colorId == null ? GENERAL : String(image.colorId));
const bySortOrder = (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id;

const emptyForm = {
  published: false,
  webName: "",
  department: "",
  section: "",
  webGroup: "",
  description: "",
  sortOrder: "0",
};

const loadImageElement = (file) =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("No se pudo leer la imagen. Use un archivo JPG o PNG."));
    };
    img.src = objectUrl;
  });

const renderJpeg = (img, maxSide, quality) =>
  new Promise((resolve, reject) => {
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    // Fondo blanco: el JPEG no tiene transparencia y un PNG transparente saldría negro.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No se pudo preparar la imagen."))),
      "image/jpeg",
      quality
    );
  });

/** Reduce la foto en el navegador: versión grande (máx. 1600 px, bajo 950 KB) y miniatura (máx. 450 px). */
const prepareImage = async (file) => {
  const img = await loadImageElement(file);
  if (!img.naturalWidth || !img.naturalHeight) {
    throw new Error("La imagen está vacía o dañada.");
  }

  let maxSide = LARGE_MAX_SIDE;
  let quality = 0.85;
  let large = await renderJpeg(img, maxSide, quality);
  while (large.size > MAX_UPLOAD_BYTES && maxSide > 400) {
    if (quality > 0.6) {
      quality -= 0.1;
    } else {
      maxSide = Math.round(maxSide * 0.85);
      quality = 0.8;
    }
    large = await renderJpeg(img, maxSide, quality);
  }
  if (large.size > MAX_UPLOAD_BYTES) {
    throw new Error("No se pudo reducir la imagen lo suficiente para subirla.");
  }

  const thumb = await renderJpeg(img, THUMB_MAX_SIDE, 0.8);
  const baseName = (file.name || "foto").replace(/\.[^.]+$/, "") || "foto";
  return { large, thumb, fileName: `${baseName}.jpg` };
};

/**
 * Administración de la "Tienda en línea" de un producto ya guardado:
 * datos que se muestran en la web y fotos por color.
 */
function ProductWebPanel({ productId, productName }) {
  const [form, setForm] = useState(emptyForm);
  const [legacyCode, setLegacyCode] = useState(null);
  const [images, setImages] = useState([]);
  const [colors, setColors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [uploadColor, setUploadColor] = useState(GENERAL);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploadErrors, setUploadErrors] = useState([]);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageToDelete, setImageToDelete] = useState(null);
  const fileInputRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyData = useCallback((data) => {
    setForm({
      published: Boolean(data.published),
      webName: data.webName || "",
      department: data.department || "",
      section: data.section || "",
      webGroup: data.webGroup || "",
      description: data.description || "",
      sortOrder: data.sortOrder == null ? "0" : String(data.sortOrder),
    });
    setLegacyCode(data.legacyCode ?? null);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [data, colorList] = await Promise.all([
        getProductWeb(productId),
        getColors().catch(() => []),
      ]);
      if (!mountedRef.current) return;
      applyData(data || {});
      setImages((data && data.images) || []);
      setColors(colorList || []);
    } catch (err) {
      if (!mountedRef.current) return;
      setLoadError(err.message || "No se pudieron cargar los datos de la tienda. Revise su conexión.");
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [productId, applyData]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const uploading = uploadProgress !== null;
  const busy = saving || uploading || imageBusy;

  const sortedColors = useMemo(
    () => [...colors].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "es")),
    [colors]
  );

  const sectionOptions = useMemo(
    () => (form.section && !SECTIONS.includes(form.section) ? [...SECTIONS, form.section] : SECTIONS),
    [form.section]
  );

  const groups = useMemo(() => {
    const map = new Map();
    images.forEach((image) => {
      const key = groupKeyOf(image);
      if (!map.has(key)) {
        const color = colors.find((c) => String(c.id) === key);
        map.set(key, {
          key,
          name: key === GENERAL ? "General (sin color)" : image.colorName || (color && color.name) || `Color ${key}`,
          items: [],
        });
      }
      map.get(key).items.push(image);
    });
    const list = Array.from(map.values());
    list.forEach((group) => group.items.sort(bySortOrder));
    return list.sort((a, b) => {
      if (a.key === GENERAL) return -1;
      if (b.key === GENERAL) return 1;
      return a.name.localeCompare(b.name, "es");
    });
  }, [images, colors]);

  const missingForPublish = form.published && (!form.department || !form.section);
  const publishedWithoutImages = form.published && images.length === 0;
  const sortOrderNumber = Number(form.sortOrder === "" ? 0 : form.sortOrder);
  const sortOrderInvalid =
    !Number.isInteger(sortOrderNumber) || sortOrderNumber < 0 || sortOrderNumber > MAX_SORT_ORDER;

  const handleChange = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setFormError("");
  };

  const handleSave = async () => {
    if (missingForPublish) {
      const message = "Para publicar el producto en la tienda elija primero el departamento y la sección.";
      setFormError(message);
      showError(message);
      return;
    }
    if (sortOrderInvalid) {
      const message = `El orden debe ser un número entero entre 0 y ${MAX_SORT_ORDER}.`;
      setFormError(message);
      showError(message);
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      const saved = await saveProductWeb(productId, {
        published: form.published,
        webName: textOrNull(form.webName),
        department: form.department || null,
        section: form.section || null,
        webGroup: textOrNull(form.webGroup),
        description: textOrNull(form.description),
        sortOrder: sortOrderNumber,
        legacyCode,
      });
      if (!mountedRef.current) return;
      if (saved) {
        applyData(saved);
        if (Array.isArray(saved.images)) setImages(saved.images);
      }
      showSuccess("Datos de la tienda guardados correctamente.");
      if (publishedWithoutImages) {
        showWarning("El producto quedó publicado pero aún no tiene fotos. Agregue al menos una.");
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const message = err.message || "No se pudieron guardar los datos de la tienda.";
      setFormError(message);
      showError(message);
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleFilesSelected = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (files.length === 0) return;

    const colorId = uploadColor === GENERAL ? null : Number(uploadColor);
    const existing = images.filter((image) => groupKeyOf(image) === uploadColor);
    let nextSortOrder = existing.reduce((max, image) => Math.max(max, (image.sortOrder ?? 0) + 1), 0);
    const failures = [];
    let uploaded = 0;

    setUploadErrors([]);
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      if (!mountedRef.current) return;
      setUploadProgress({ current: index + 1, total: files.length, name: file.name });
      try {
        if (!file.type || !file.type.startsWith("image/")) {
          throw new Error("El archivo no es una imagen.");
        }
        const prepared = await prepareImage(file);
        const created = await uploadProductWebImage(productId, {
          file: prepared.large,
          thumb: prepared.thumb,
          fileName: prepared.fileName,
          colorId,
          sortOrder: nextSortOrder,
        });
        nextSortOrder += 1;
        uploaded += 1;
        if (mountedRef.current && created) {
          setImages((current) => [...current, created]);
        }
      } catch (err) {
        failures.push({ name: file.name, message: err.message || "Error al subir la foto" });
        if (mountedRef.current) setUploadErrors([...failures]);
      }
    }

    if (!mountedRef.current) return;
    setUploadProgress(null);
    if (uploaded > 0) {
      showSuccess(`${uploaded} foto${uploaded === 1 ? "" : "s"} subida${uploaded === 1 ? "" : "s"} correctamente.`);
    }
    if (failures.length > 0) {
      showError(`${failures.length} foto${failures.length === 1 ? "" : "s"} no se pudo${failures.length === 1 ? "" : "ieron"} subir. Revise el detalle.`);
    }
  };

  const handleMove = async (group, index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= group.items.length) return;

    const reordered = [...group.items];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    const order = reordered.map((image, position) => ({ id: image.id, sortOrder: position }));
    const previous = images;
    const applyOrder = (list) => {
      const byId = new Map(list.map((item) => [item.id, item.sortOrder]));
      setImages((current) =>
        current.map((image) => (byId.has(image.id) ? { ...image, sortOrder: byId.get(image.id) } : image))
      );
    };

    setImageBusy(true);
    applyOrder(order);
    try {
      const result = await updateProductWebImagesOrder(productId, order);
      if (mountedRef.current && Array.isArray(result)) applyOrder(result);
    } catch (err) {
      if (!mountedRef.current) return;
      setImages(previous);
      showError(err.message || "No se pudo guardar el orden de las fotos.");
    } finally {
      if (mountedRef.current) setImageBusy(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!imageToDelete) return;
    const imageId = imageToDelete.id;
    setImageBusy(true);
    try {
      await deleteProductWebImage(imageId);
      if (!mountedRef.current) return;
      setImages((current) => current.filter((image) => image.id !== imageId));
      showSuccess("Foto eliminada.");
    } catch (err) {
      if (mountedRef.current) showError(err.message || "No se pudo eliminar la foto.");
    } finally {
      if (mountedRef.current) {
        setImageBusy(false);
        setImageToDelete(null);
      }
    }
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <Spinner color="primary" />
        <p className="mt-2 mb-0 text-muted">Cargando datos de la tienda…</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <Alert color="danger" className="mb-0">
        <p className="mb-2">{loadError}</p>
        <Button color="secondary" size="sm" className="m-0" onClick={loadData}>
          Reintentar
        </Button>
      </Alert>
    );
  }

  return (
    <div>
      <h5 className="mb-1">Datos en la tienda</h5>
      <p className="small text-muted mb-3">
        Así se muestra el producto en la tienda en línea. Los cambios se aplican al presionar «Guardar».
      </p>

      <FormGroup>
        <CustomInput
          type="switch"
          id={`product-web-published-${productId}`}
          label="Publicar en la tienda"
          checked={form.published}
          disabled={busy}
          onChange={(e) => handleChange("published", e.target.checked)}
        />
        <small className="text-muted">
          {form.published
            ? "El producto se verá en la tienda en línea."
            : "El producto está oculto: los clientes no lo ven en la tienda."}
        </small>
      </FormGroup>

      {missingForPublish && (
        <Alert color="danger">
          Para publicar el producto elija el <strong>departamento</strong> y la <strong>sección</strong>.
        </Alert>
      )}
      {publishedWithoutImages && (
        <Alert color="warning">
          Este producto aún no tiene fotos. Puede guardarlo, pero en la tienda se verá sin imagen: agregue al menos una
          foto abajo.
        </Alert>
      )}

      <Row>
        <Col md="6">
          <FormGroup>
            <Label for={`product-web-name-${productId}`}>Nombre en la tienda</Label>
            <Input
              id={`product-web-name-${productId}`}
              type="text"
              value={form.webName}
              placeholder={productName || "Nombre del producto"}
              disabled={busy}
              onChange={(e) => handleChange("webName", e.target.value)}
            />
            <small className="text-muted">Si lo deja vacío se usa el nombre del producto.</small>
          </FormGroup>
        </Col>
        <Col md="3">
          <FormGroup>
            <Label for={`product-web-department-${productId}`}>Departamento</Label>
            <Input
              id={`product-web-department-${productId}`}
              type="select"
              value={form.department}
              invalid={form.published && !form.department}
              disabled={busy}
              onChange={(e) => handleChange("department", e.target.value)}
            >
              <option value="">Seleccione…</option>
              {DEPARTMENTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Input>
          </FormGroup>
        </Col>
        <Col md="3">
          <FormGroup>
            <Label for={`product-web-section-${productId}`}>Sección</Label>
            <Input
              id={`product-web-section-${productId}`}
              type="select"
              value={form.section}
              invalid={form.published && !form.section}
              disabled={busy}
              onChange={(e) => handleChange("section", e.target.value)}
            >
              <option value="">Seleccione…</option>
              {sectionOptions.map((section) => (
                <option key={section} value={section}>
                  {capitalize(section)}
                </option>
              ))}
            </Input>
          </FormGroup>
        </Col>
      </Row>
      <Row>
        <Col md="6">
          <FormGroup>
            <Label for={`product-web-group-${productId}`}>Grupo</Label>
            <Input
              id={`product-web-group-${productId}`}
              type="text"
              maxLength={80}
              value={form.webGroup}
              placeholder="Ej: Casual, Formal, Llaveros"
              disabled={busy}
              onChange={(e) => handleChange("webGroup", e.target.value)}
            />
          </FormGroup>
        </Col>
        <Col md="3">
          <FormGroup>
            <Label for={`product-web-order-${productId}`}>Orden</Label>
            <Input
              id={`product-web-order-${productId}`}
              type="number"
              min="0"
              max={MAX_SORT_ORDER}
              step="1"
              value={form.sortOrder}
              invalid={sortOrderInvalid}
              disabled={busy}
              onChange={(e) => handleChange("sortOrder", e.target.value)}
            />
            <small className="text-muted">Los números menores aparecen primero.</small>
          </FormGroup>
        </Col>
      </Row>
      <FormGroup>
        <Label for={`product-web-description-${productId}`}>Descripción</Label>
        <Input
          id={`product-web-description-${productId}`}
          type="textarea"
          rows="5"
          maxLength={5000}
          style={{ maxHeight: "none", minHeight: 120 }}
          value={form.description}
          placeholder="Escriba un párrafo por línea."
          disabled={busy}
          onChange={(e) => handleChange("description", e.target.value)}
        />
        <small className="text-muted">
          Cada línea es un párrafo en la tienda. {form.description.length} / 5000 caracteres.
        </small>
      </FormGroup>

      {formError && <Alert color="danger">{formError}</Alert>}

      <div className="d-flex justify-content-end">
        <Button color="primary" className="m-0" disabled={busy} onClick={handleSave}>
          {saving ? (
            <>
              <Spinner size="sm" className="mr-2" />
              Guardando…
            </>
          ) : (
            "Guardar"
          )}
        </Button>
      </div>

      <hr />

      <h5 className="mb-1">Fotos por color</h5>
      <p className="small text-muted mb-3">
        Elija el color y luego las fotos. Se reducen automáticamente antes de subirse y quedan guardadas de inmediato
        (no hace falta presionar «Guardar»).
      </p>

      <Row className="align-items-end">
        <Col md="5">
          <FormGroup>
            <Label for={`product-web-color-${productId}`}>Color de las fotos</Label>
            <Input
              id={`product-web-color-${productId}`}
              type="select"
              value={uploadColor}
              disabled={busy}
              onChange={(e) => setUploadColor(e.target.value)}
            >
              <option value={GENERAL}>General (sin color)</option>
              {sortedColors.map((color) => (
                <option key={color.id} value={String(color.id)}>
                  {color.name}
                </option>
              ))}
            </Input>
          </FormGroup>
        </Col>
        <Col md="7">
          <FormGroup>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              style={{ display: "none" }}
              onChange={handleFilesSelected}
            />
            <Button
              color="info"
              className="m-0"
              disabled={busy}
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
            >
              <i className="fa fa-upload mr-1" /> Elegir fotos
            </Button>
            <small className="text-muted ml-2">Puede elegir varias a la vez.</small>
          </FormGroup>
        </Col>
      </Row>

      {uploading && (
        <div className="mb-3">
          <div className="small mb-1">
            Subiendo foto {uploadProgress.current} de {uploadProgress.total}: {uploadProgress.name}
          </div>
          <Progress animated value={(uploadProgress.current / uploadProgress.total) * 100} />
        </div>
      )}

      {uploadErrors.length > 0 && (
        <Alert color="danger" toggle={uploading ? undefined : () => setUploadErrors([])}>
          <strong>No se pudieron subir estas fotos:</strong>
          <ul className="mb-0 pl-3">
            {uploadErrors.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                {item.name}: {item.message}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {groups.length === 0 ? (
        <div className="text-center text-muted py-4">Este producto aún no tiene fotos para la tienda</div>
      ) : (
        groups.map((group) => (
          <div key={group.key} className="mb-3">
            <div className="d-flex align-items-center mb-2">
              <strong>{group.name}</strong>
              <Badge color="info" pill className="ml-2 mb-0">
                {group.items.length} foto{group.items.length === 1 ? "" : "s"}
              </Badge>
            </div>
            <div className="d-flex flex-wrap" style={{ gap: 12 }}>
              {group.items.map((image, index) => (
                <div
                  key={image.id}
                  className="border rounded p-2 text-center"
                  style={{ width: 150, background: "#fff" }}
                >
                  <div style={{ position: "relative" }}>
                    <img
                      src={image.thumbUrl || image.url}
                      alt={`${group.name} ${index + 1}`}
                      style={{ width: "100%", height: 130, objectFit: "cover", borderRadius: 4 }}
                    />
                    {index === 0 && (
                      <Badge color="success" style={{ position: "absolute", top: 4, left: 4, margin: 0 }}>
                        Principal
                      </Badge>
                    )}
                  </div>
                  <div className="mt-2 d-flex justify-content-center">
                    <Button
                      color="secondary"
                      size="sm"
                      className="btn-icon btn-link m-0"
                      title="Mover antes"
                      aria-label="Mover antes"
                      disabled={busy || index === 0}
                      onClick={() => handleMove(group, index, -1)}
                    >
                      <i className="fa fa-arrow-left" />
                    </Button>
                    <Button
                      color="secondary"
                      size="sm"
                      className="btn-icon btn-link m-0"
                      title="Mover después"
                      aria-label="Mover después"
                      disabled={busy || index === group.items.length - 1}
                      onClick={() => handleMove(group, index, 1)}
                    >
                      <i className="fa fa-arrow-right" />
                    </Button>
                    <Button
                      color="danger"
                      size="sm"
                      className="btn-icon btn-link remove m-0"
                      title="Eliminar foto"
                      aria-label="Eliminar foto"
                      disabled={busy}
                      onClick={() => setImageToDelete({ id: image.id, groupName: group.name })}
                    >
                      <i className="fa fa-times" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))
      )}

      <ConfirmModal
        isOpen={Boolean(imageToDelete)}
        toggle={() => setImageToDelete(null)}
        onConfirm={handleDeleteConfirm}
        title="Eliminar foto"
        message={`¿Está seguro de eliminar esta foto de "${imageToDelete?.groupName || ""}"? Esta acción no se puede deshacer.`}
        confirmText="Eliminar"
        cancelText="Cancelar"
        confirmColor="danger"
      />
    </div>
  );
}

export default ProductWebPanel;
