/**
 * Servicio para la "Tienda en línea" de un producto: datos web y fotos por color.
 */

import { getAuthHeader } from './authService';
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080/api';

const readError = async (response, fallback) => {
  if (response.status === 413) {
    return 'La imagen pesa demasiado para el servidor (máximo 1 MB).';
  }
  const errorData = await response.json().catch(() => ({ message: fallback }));
  return (errorData && (errorData.message || errorData.error)) || fallback;
};

const assertProductId = (productId) => {
  if (!productId || productId === 'undefined' || productId === 'null') {
    throw new Error('ID de producto inválido');
  }
};

export const getProductWeb = async (productId) => {
  assertProductId(productId);
  const response = await fetch(`${API_URL}/product-web/${productId}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeader()
    }
  });

  if (!response.ok) {
    throw new Error(await readError(response, 'Error al obtener los datos de la tienda'));
  }

  return await response.json();
};

/**
 * Reemplazo completo: `data` debe traer todos los campos
 * (published, webName, department, section, webGroup, description, sortOrder, legacyCode).
 */
export const saveProductWeb = async (productId, data) => {
  assertProductId(productId);
  const response = await fetch(`${API_URL}/product-web/${productId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeader()
    },
    body: JSON.stringify(data)
  });

  if (!response.ok) {
    throw new Error(await readError(response, 'Error al guardar los datos de la tienda'));
  }

  return await response.json();
};

/**
 * Sube una foto. `file` y `thumb` son Blob/File ya reducidos; `colorId` vacío = imagen general.
 */
export const uploadProductWebImage = async (productId, { file, thumb, fileName, colorId, sortOrder }) => {
  assertProductId(productId);
  if (!file) {
    throw new Error('No se seleccionó archivo');
  }

  const name = fileName || 'foto.jpg';
  const formData = new FormData();
  formData.append('file', file, name);
  if (thumb) {
    formData.append('thumb', thumb, `thumb-${name}`);
  }
  if (colorId !== null && colorId !== undefined && colorId !== '') {
    formData.append('colorId', String(colorId));
  }
  formData.append('sortOrder', String(sortOrder ?? 0));

  const response = await fetch(`${API_URL}/product-web/${productId}/images`, {
    method: 'POST',
    headers: {
      ...getAuthHeader()
    },
    body: formData
  });

  if (!response.ok) {
    throw new Error(await readError(response, 'Error al subir la foto'));
  }

  return await response.json();
};

/** `order` es una lista de { id, sortOrder }. Devuelve la lista de imágenes. */
export const updateProductWebImagesOrder = async (productId, order) => {
  assertProductId(productId);
  const response = await fetch(`${API_URL}/product-web/${productId}/images/order`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeader()
    },
    body: JSON.stringify(order)
  });

  if (!response.ok) {
    throw new Error(await readError(response, 'Error al guardar el orden de las fotos'));
  }

  return await response.json();
};

export const deleteProductWebImage = async (imageId) => {
  if (!imageId) {
    throw new Error('ID de imagen inválido');
  }
  const response = await fetch(`${API_URL}/product-web/images/${imageId}`, {
    method: 'DELETE',
    headers: {
      ...getAuthHeader()
    }
  });

  if (!response.ok) {
    throw new Error(await readError(response, 'Error al eliminar la foto'));
  }

  return true;
};
