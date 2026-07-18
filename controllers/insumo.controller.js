// src/controllers/insumo.controller.js - CORREGIDO
import db from "../config/db.js";

// ✅ VERSIÓN MEJORADA: Permite filtrar por activos/inactivos
export const getInsumos = async (req, res) => {
  try {
    const { soloActivos } = req.query;
    
    // Construir consulta dinámica
    let query = `
      SELECT 
        i.*, 
        pr.razon_social as proveedor_principal_nombre,
        pr.id_proveedor as proveedor_principal_id
      FROM insumo i
      LEFT JOIN proveedor pr ON i.id_proveedor_principal = pr.id_proveedor
    `;
    
    // ✅ Si soloActivos = 'true', filtrar por activos
    if (soloActivos === 'true') {
      query += ` WHERE i.activo = 1`;
    }
    
    query += ` ORDER BY i.activo DESC, i.nombre`;
    
    const [rows] = await db.query(query);
    
    const insumosMapeados = rows.map(insumo => ({
      id_insumo: insumo.id_insumo,
      nombre: insumo.nombre,
      descripcion: insumo.descripcion,
      unidad_medida: insumo.unidad_medida,
      costo_promedio: insumo.costo_promedio,
      stock_actual: insumo.stock_actual,
      stock_minimo: insumo.stock_minimo,
      id_proveedor_principal: insumo.id_proveedor_principal,
      activo: insumo.activo,
      fecha_creacion: insumo.fecha_creacion,
      proveedor_principal: insumo.proveedor_principal_nombre ? {
        razon_social: insumo.proveedor_principal_nombre,
        id_proveedor: insumo.proveedor_principal_id
      } : null
    }));
    
    res.json(insumosMapeados);
  } catch (error) {
    console.error("Error al obtener insumos:", error);
    res.status(500).json({ message: "Error al obtener insumos" });
  }
};

// ✅ EL RESTO DE MÉTODOS SE MANTIENEN IGUAL
export const getInsumoById = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT 
        i.*,
        pr.razon_social as proveedor_principal_nombre,
        pr.id_proveedor as proveedor_principal_id
      FROM insumo i
      LEFT JOIN proveedor pr ON i.id_proveedor_principal = pr.id_proveedor
      WHERE i.id_insumo = ?`,
      [req.params.id]
    );
    
    if (rows.length === 0) {
      return res.status(404).json({ message: "Insumo no encontrado" });
    }
    
    const insumo = rows[0];
    const insumoMapeado = {
      id_insumo: insumo.id_insumo,
      nombre: insumo.nombre,
      descripcion: insumo.descripcion,
      unidad_medida: insumo.unidad_medida,
      costo_promedio: insumo.costo_promedio,
      stock_actual: insumo.stock_actual,
      stock_minimo: insumo.stock_minimo,
      id_proveedor_principal: insumo.id_proveedor_principal,
      activo: insumo.activo,
      fecha_creacion: insumo.fecha_creacion,
      proveedor_principal: insumo.proveedor_principal_nombre ? {
        razon_social: insumo.proveedor_principal_nombre,
        id_proveedor: insumo.proveedor_principal_id
      } : null
    };
    
    res.json(insumoMapeado);
  } catch (error) {
    console.error("Error al obtener insumo:", error);
    res.status(500).json({ message: "Error al obtener insumo" });
  }
};

// ✅ createInsumo - sin costo_promedio ni id_proveedor_principal (opcionales)
export const createInsumo = async (req, res) => {
  try {
    const { nombre, descripcion, unidad_medida, stock_minimo } = req.body;
    
    const [result] = await db.query(
      `INSERT INTO insumo 
       (nombre, descripcion, unidad_medida, stock_minimo) 
       VALUES (?, ?, ?, ?)`,
      [nombre, descripcion, unidad_medida, stock_minimo]
    );

    res.status(201).json({ 
      message: "Insumo creado correctamente",
      id_insumo: result.insertId
    });
  } catch (error) {
    console.error("Error al crear insumo:", error);
    res.status(500).json({ message: "Error al crear insumo" });
  }
};

// ✅ updateInsumo - corregido
export const updateInsumo = async (req, res) => {
  try {
    const { nombre, descripcion, unidad_medida, stock_minimo, activo } = req.body;
    const id_insumo = req.params.id;

    // Validaciones
    if (!nombre || nombre.trim() === '') {
      return res.status(400).json({ message: "El nombre del insumo es obligatorio" });
    }

    if (!unidad_medida || unidad_medida.trim() === '') {
      return res.status(400).json({ message: "La unidad de medida es obligatoria" });
    }

    if (stock_minimo === undefined || stock_minimo === null || stock_minimo < 0) {
      return res.status(400).json({ message: "El stock mínimo debe ser un número válido" });
    }

    await db.query(
      `UPDATE insumo 
       SET nombre = ?, 
           descripcion = ?, 
           unidad_medida = ?, 
           stock_minimo = ?,
           activo = ?
       WHERE id_insumo = ?`,
      [
        nombre.trim(),
        descripcion || null,
        unidad_medida,
        stock_minimo,
        activo !== undefined ? (activo ? 1 : 0) : 1,
        id_insumo
      ]
    );

    res.json({ message: "Insumo actualizado correctamente" });
  } catch (error) {
    console.error("Error al actualizar insumo:", error);
    res.status(500).json({ message: "Error al actualizar insumo" });
  }
};

// ✅ deleteInsumo - desactivar (soft delete)
export const deleteInsumo = async (req, res) => {
  try {
    await db.query(
      "UPDATE insumo SET activo = 0 WHERE id_insumo = ?",
      [req.params.id]
    );

    res.json({ message: "Insumo desactivado correctamente" });
  } catch (error) {
    console.error("Error al desactivar insumo:", error);
    res.status(500).json({ message: "Error al desactivar insumo" });
  }
};