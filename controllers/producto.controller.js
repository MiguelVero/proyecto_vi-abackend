import db from "../config/db.js";

// src/controllers/producto.controller.js - getProductos
export const getProductos = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        p.*,
        (SELECT COUNT(*) FROM receta_producto r WHERE r.id_producto = p.id_producto AND r.activo = 1) > 0 AS tiene_receta
      FROM producto p
    `);
    
    const productosMapeados = rows.map(producto => ({
      id_producto: producto.id_producto,
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      precio: producto.precio,
      stock: producto.stock,
      stock_minimo: producto.stock_minimo,
      categoriaId: producto.id_categoria,
      marcaId: producto.id_marca,
      paisOrigenId: producto.id_pais_origen,
      // ✅ NUEVO: Incluir el estado activo como booleano
      activo: Boolean(producto.activo),
      tiene_receta: Boolean(producto.tiene_receta) // ✅ NUEVO
    }));
    
    res.json(productosMapeados);
  } catch (error) {
    console.error("Error al obtener productos:", error);
    res.status(500).json({ message: "Error al obtener productos" });
  }
};

// Obtener producto por ID
export const getProductoById = async (req, res) => {
  try {
    const [rows] = await db.query("SELECT * FROM producto WHERE id_producto = ?", [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ message: "Producto no encontrado" });
    
    const producto = rows[0];
    // Mapear nombres de columnas
    const productoMapeado = {
      id_producto: producto.id_producto,
      nombre: producto.nombre,
      descripcion: producto.descripcion,
      precio: producto.precio,
      stock: producto.stock,
      stock_minimo: producto.stock_minimo, // 👈 NUEVO
      categoriaId: producto.id_categoria ,
      marcaId: producto.id_marca,
      paisOrigenId: producto.id_pais_origen
    };
    
    res.json(productoMapeado);
  } catch (error) {
    console.error("Error al obtener producto:", error);
    res.status(500).json({ message: "Error al obtener producto" });
  }
};

// Agregar producto nuevo
export const createProducto = async (req, res) => {
  try {
    // ✅ Eliminamos proveedorId del destructuring
    const { 
      nombre, 
      descripcion, 
      precio, 
      categoriaId, 
      marcaId, 
      paisOrigenId,
      stockMinimo // 👈 NUEVO
    } = req.body;
    
    const stock = 0; // Siempre 0 al crear

    const [result] = await db.query(
      `INSERT INTO producto 
       (nombre, descripcion, precio, stock,stock_minimo, id_categoria, id_marca, id_pais_origen) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [nombre, descripcion, precio, stock,stockMinimo || 0, categoriaId, marcaId, paisOrigenId]
    );
    
    res.status(201).json({ 
      id: result.insertId, 
      message: "Producto creado correctamente" 
    });
  } catch (error) {
    console.error("Error al crear producto:", error);
    res.status(500).json({ message: "Error al crear producto" });
  }
};

// producto.controller.js (ya lo tienes actualizado con la query dinámica)
// Solo asegúrate de que el campo 'activo' se pueda actualizar

export const updateProducto = async (req, res) => {
  try {
    const { id } = req.params;
    const { nombre, descripcion, precio, stock, stockMinimo, categoriaId, marcaId, paisOrigenId, activo } = req.body;

    const updates = [];
    const values = [];

    if (nombre !== undefined) { updates.push('nombre = ?'); values.push(nombre); }
    if (descripcion !== undefined) { updates.push('descripcion = ?'); values.push(descripcion); }
    if (precio !== undefined) { updates.push('precio = ?'); values.push(precio); }
    if (stock !== undefined && stock !== null) { updates.push('stock = ?'); values.push(stock); }
    if (stockMinimo !== undefined) { updates.push('stock_minimo = ?'); values.push(stockMinimo || 0); }
    if (categoriaId !== undefined) { updates.push('id_categoria = ?'); values.push(categoriaId); }
    if (marcaId !== undefined) { updates.push('id_marca = ?'); values.push(marcaId); }
    if (paisOrigenId !== undefined) { updates.push('id_pais_origen = ?'); values.push(paisOrigenId); }
    // ✅ Permitir actualizar 'activo'
    if (activo !== undefined) { updates.push('activo = ?'); values.push(activo); }

    if (updates.length === 0) {
      return res.status(400).json({ message: "No hay campos para actualizar" });
    }

    values.push(id);
    const query = `UPDATE producto SET ${updates.join(', ')} WHERE id_producto = ?`;
    const [result] = await db.query(query, values);

    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Producto no encontrado" });

    res.json({ message: "Producto actualizado correctamente" });
  } catch (error) {
    console.error("Error al actualizar producto:", error);
    res.status(500).json({ message: "Error al actualizar producto" });
  }
};
