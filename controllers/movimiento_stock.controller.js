// src/controllers/movimiento_stock.controller.js
import db from "../config/db.js";

// ============================================
// 📥 OBTENER TODOS LOS MOVIMIENTOS
// ============================================
export const getMovimientos = async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT 
        m.id_movimiento,
        m.id_producto,
        m.tipo_movimiento,
        m.cantidad,
        m.fecha,
        m.descripcion,
        m.id_usuario,
        m.id_lote,
        p.nombre as nombre_producto,
        p.stock as stock_actual,
        u.nombre_usuario,
        per.nombre_completo,
        l.numero_lote,
        l.fecha_caducidad
      FROM movimiento_stock m
      LEFT JOIN producto p ON m.id_producto = p.id_producto
      LEFT JOIN usuario u ON m.id_usuario = u.id_usuario
      LEFT JOIN persona per ON u.id_persona = per.id_persona
      LEFT JOIN lote_producto l ON m.id_lote = l.id_lote
      ORDER BY m.fecha DESC`);
    
    const movimientosMapeados = rows.map(mov => ({
      id_movimiento: mov.id_movimiento,
      id_producto: mov.id_producto,
      tipo_movimiento: mov.tipo_movimiento,
      cantidad: mov.cantidad,
      fecha: mov.fecha,
      descripcion: mov.descripcion,
      id_usuario: mov.id_usuario,
      id_lote: mov.id_lote,
      producto: {
        nombre: mov.nombre_producto,
        stock: mov.stock_actual
      },
      usuario: {
        id_usuario: mov.id_usuario,
        username: mov.nombre_usuario,
        nombre: mov.nombre_completo
      },
      lote: mov.id_lote ? {
        numero_lote: mov.numero_lote,
        fecha_caducidad: mov.fecha_caducidad
      } : null
    }));
    
    res.json(movimientosMapeados);
  } catch (error) {
    console.error("Error al obtener movimientos:", error);
    res.status(500).json({ message: "Error al obtener movimientos" });
  }
};

// ============================================
// 🔍 OBTENER MOVIMIENTOS POR PRODUCTO
// ============================================
export const getMovimientosByProducto = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT 
        m.id_movimiento,
        m.id_producto,
        m.tipo_movimiento,
        m.cantidad,
        m.fecha,
        m.descripcion,
        m.id_usuario,
        m.id_lote,
        p.nombre as nombre_producto,
        p.stock as stock_actual,
        u.nombre_usuario,
        per.nombre_completo,
        l.numero_lote,
        l.fecha_caducidad
       FROM movimiento_stock m
       LEFT JOIN producto p ON m.id_producto = p.id_producto
       LEFT JOIN usuario u ON m.id_usuario = u.id_usuario
       LEFT JOIN persona per ON u.id_persona = per.id_persona
       LEFT JOIN lote_producto l ON m.id_lote = l.id_lote
       WHERE m.id_producto = ?
       ORDER BY m.fecha DESC`,
      [req.params.id_producto]
    );
    
    const movimientosMapeados = rows.map(mov => ({
      id_movimiento: mov.id_movimiento,
      id_producto: mov.id_producto,
      tipo_movimiento: mov.tipo_movimiento,
      cantidad: mov.cantidad,
      fecha: mov.fecha,
      descripcion: mov.descripcion,
      id_usuario: mov.id_usuario,
      id_lote: mov.id_lote,
      producto: {
        nombre: mov.nombre_producto,
        stock: mov.stock_actual
      },
      usuario: {
        id_usuario: mov.id_usuario,
        username: mov.nombre_usuario,
        nombre: mov.nombre_completo
      },
      lote: mov.id_lote ? {
        numero_lote: mov.numero_lote,
        fecha_caducidad: mov.fecha_caducidad
      } : null
    }));
    
    res.json(movimientosMapeados);
  } catch (error) {
    console.error("Error al obtener movimientos del producto:", error);
    res.status(500).json({ message: "Error al obtener movimientos del producto" });
  }
};

// ============================================
// ➕ CREAR MOVIMIENTO (LÓGICA CORREGIDA)
// ============================================
export const createMovimiento = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const { id_producto, tipo_movimiento, cantidad, descripcion, id_lote } = req.body;
    const id_usuario = req.user.id_usuario;

    console.log('📦 DATOS MOVIMIENTO RECIBIDOS:', { 
      id_producto, tipo_movimiento, cantidad, id_lote, id_usuario 
    });

    // Validaciones básicas
    if (!id_producto || !tipo_movimiento || !cantidad) {
      await connection.rollback();
      return res.status(400).json({ message: "Faltan campos obligatorios" });
    }

    const tiposValidos = ['ingreso', 'egreso', 'ajuste', 'devolucion'];
    if (!tiposValidos.includes(tipo_movimiento)) {
      await connection.rollback();
      return res.status(400).json({ message: "Tipo de movimiento no válido" });
    }

    // 🟢 NUEVA VALIDACIÓN: Verificar si es un ingreso con lote NUEVO
    const esIngresoConLoteNuevo = tipo_movimiento === 'ingreso' && id_lote;
    let loteEsNuevo = false;

    if (esIngresoConLoteNuevo) {
      const [loteInfo] = await connection.query(
        'SELECT fecha_creacion, cantidad_inicial, cantidad_actual FROM lote_producto WHERE id_lote = ?',
        [id_lote]
      );
      
      if (loteInfo.length > 0) {
        const lote = loteInfo[0];
        const fechaCreacion = new Date(lote.fecha_creacion);
        const ahora = new Date();
        const diferenciaMinutos = (ahora - fechaCreacion) / (1000 * 60);
        loteEsNuevo = diferenciaMinutos < 5;
      }
    }

    // ✅ VALIDACIÓN DE STOCK Y LOTE
    if (id_lote) {
      const [loteRows] = await connection.query(
        'SELECT cantidad_actual, cantidad_inicial FROM lote_producto WHERE id_lote = ? AND activo = 1',
        [id_lote]
      );
      
      if (loteRows.length === 0) {
        await connection.rollback();
        return res.status(404).json({ message: "Lote no encontrado o inactivo" });
      }

      const lote = loteRows[0];

      // Validar stock suficiente para egresos y ajustes negativos
      if ((tipo_movimiento === 'egreso' || (tipo_movimiento === 'ajuste' && cantidad < 0)) && lote.cantidad_actual < Math.abs(cantidad)) {
        await connection.rollback();
        return res.status(400).json({ 
          message: `Stock insuficiente en el lote. Disponible: ${lote.cantidad_actual}` 
        });
      }

      // ✅ VALIDACIÓN NUEVA: No permitir que un lote supere su capacidad inicial
      // (Esto aplica para devoluciones, ingresos y ajustes positivos)
      if ((tipo_movimiento === 'devolucion' || tipo_movimiento === 'ingreso' || (tipo_movimiento === 'ajuste' && cantidad > 0)) && !loteEsNuevo) {
        const nuevoStock = lote.cantidad_actual + Math.abs(cantidad);
        if (nuevoStock > lote.cantidad_inicial) {
          await connection.rollback();
          return res.status(400).json({ 
            message: `El lote no puede superar su capacidad inicial de ${lote.cantidad_inicial} unidades. Stock actual: ${lote.cantidad_actual}. Intentas agregar: ${Math.abs(cantidad)}.` 
          });
        }
      }
    }

    // Insertar movimiento
    const [result] = await connection.query(
      `INSERT INTO movimiento_stock 
       (id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_lote) 
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_lote || null]
    );

    // ============================================
    // ✅ CORRECCIÓN DE LÓGICA DE STOCK
    // ============================================
    // Ingreso: Suma (+)
    // Egreso: Resta (-)
    // Devolución: Suma (+)
    // Ajuste: Suma (+) si es positivo, Resta (-) si es negativo.
    
    let stockModificacion = 0;
    
    if (tipo_movimiento === 'ingreso' || tipo_movimiento === 'devolucion') {
      stockModificacion = cantidad;
    } else if (tipo_movimiento === 'egreso') {
      stockModificacion = -cantidad;
    } else if (tipo_movimiento === 'ajuste') {
      // ✅ CORRECCIÓN: Si el ajuste es positivo, suma stock. Si es negativo, resta.
      stockModificacion = cantidad;
    }

    await connection.query(
      `UPDATE producto SET stock = stock + ? WHERE id_producto = ?`,
      [stockModificacion, id_producto]
    );

    // Actualizar stock del lote (solo si no es un lote nuevo)
    if (id_lote && !loteEsNuevo) {
      let loteModificacion = 0;
      
      if (tipo_movimiento === 'ingreso' || tipo_movimiento === 'devolucion') {
        loteModificacion = cantidad;
      } else if (tipo_movimiento === 'egreso') {
        loteModificacion = -cantidad;
      } else if (tipo_movimiento === 'ajuste') {
        loteModificacion = cantidad;
      }

      await connection.query(
        `UPDATE lote_producto SET cantidad_actual = cantidad_actual + ? WHERE id_lote = ?`,
        [loteModificacion, id_lote]
      );
    }

    await connection.commit();
    
    const [movimientoCompleto] = await connection.query(`
      SELECT m.*, p.nombre as nombre_producto, lp.numero_lote
      FROM movimiento_stock m
      LEFT JOIN producto p ON m.id_producto = p.id_producto
      LEFT JOIN lote_producto lp ON m.id_lote = lp.id_lote
      WHERE m.id_movimiento = ?
    `, [result.insertId]);

    res.status(201).json({ 
      movimiento: movimientoCompleto[0],
      message: "Movimiento registrado correctamente" 
    });
  } catch (error) {
    await connection.rollback();
    console.error("❌ ERROR al crear movimiento:", error);
    res.status(500).json({ 
      message: "Error al registrar movimiento",
      error: error.message 
    });
  } finally {
    connection.release();
  }
};

// ============================================
// ✏️ ACTUALIZAR MOVIMIENTO
// ============================================
export const updateMovimiento = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const { id_producto, tipo_movimiento, cantidad, descripcion } = req.body;
    const id_movimiento = req.params.id;
    const id_usuario = req.user.id_usuario;

    const [movimientoRows] = await connection.query(
      "SELECT * FROM movimiento_stock WHERE id_movimiento = ?",
      [id_movimiento]
    );
    
    if (movimientoRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Movimiento no encontrado" });
    }

    const movimientoActual = movimientoRows[0];

    // Revertir el movimiento anterior
    let stockModificacionAnterior = 0;
    if (movimientoActual.tipo_movimiento === 'ingreso' || movimientoActual.tipo_movimiento === 'devolucion') {
      stockModificacionAnterior = -movimientoActual.cantidad;
    } else if (movimientoActual.tipo_movimiento === 'egreso') {
      stockModificacionAnterior = movimientoActual.cantidad;
    } else if (movimientoActual.tipo_movimiento === 'ajuste') {
      stockModificacionAnterior = -movimientoActual.cantidad;
    }

    await connection.query(
      `UPDATE producto SET stock = stock + ? WHERE id_producto = ?`,
      [stockModificacionAnterior, movimientoActual.id_producto]
    );

    // Aplicar el nuevo movimiento
    let stockModificacionNuevo = 0;
    if (tipo_movimiento === 'ingreso' || tipo_movimiento === 'devolucion') {
      stockModificacionNuevo = cantidad;
    } else if (tipo_movimiento === 'egreso') {
      stockModificacionNuevo = -cantidad;
    } else if (tipo_movimiento === 'ajuste') {
      stockModificacionNuevo = cantidad;
    }

    await connection.query(
      `UPDATE producto SET stock = stock + ? WHERE id_producto = ?`,
      [stockModificacionNuevo, id_producto]
    );

    await connection.query(
      `UPDATE movimiento_stock 
       SET id_producto = ?, tipo_movimiento = ?, cantidad = ?, descripcion = ?, id_usuario = ?
       WHERE id_movimiento = ?`,
      [id_producto, tipo_movimiento, cantidad, descripcion, id_usuario, id_movimiento]
    );

    await connection.commit();
    res.json({ message: "Movimiento actualizado correctamente" });
  } catch (error) {
    await connection.rollback();
    console.error("Error al actualizar movimiento:", error);
    res.status(500).json({ message: "Error al actualizar movimiento" });
  } finally {
    connection.release();
  }
};

// ============================================
// 🗑️ ELIMINAR MOVIMIENTO
// ============================================
export const deleteMovimiento = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const id_movimiento = req.params.id;

    const [movimientoRows] = await connection.query(
      "SELECT * FROM movimiento_stock WHERE id_movimiento = ?",
      [id_movimiento]
    );
    
    if (movimientoRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Movimiento no encontrado" });
    }

    const movimiento = movimientoRows[0];

    let stockModificacion = 0;
    if (movimiento.tipo_movimiento === 'ingreso' || movimiento.tipo_movimiento === 'devolucion') {
      stockModificacion = -movimiento.cantidad;
    } else if (movimiento.tipo_movimiento === 'egreso') {
      stockModificacion = movimiento.cantidad;
    } else if (movimiento.tipo_movimiento === 'ajuste') {
      stockModificacion = -movimiento.cantidad;
    }

    await connection.query(
      `UPDATE producto SET stock = stock + ? WHERE id_producto = ?`,
      [stockModificacion, movimiento.id_producto]
    );

    await connection.query(
      "DELETE FROM movimiento_stock WHERE id_movimiento = ?",
      [id_movimiento]
    );

    await connection.commit();
    res.json({ message: "Movimiento eliminado correctamente" });
  } catch (error) {
    await connection.rollback();
    console.error("Error al eliminar movimiento:", error);
    res.status(500).json({ message: "Error al eliminar movimiento" });
  } finally {
    connection.release();
  }
};

// ============================================
// 🔍 VERIFICAR SINCRONIZACIÓN DE STOCK
// ============================================
export const verificarSincronizacionStock = async (req, res) => {
  try {
    const [productos] = await db.query(`
      SELECT 
        p.id_producto,
        p.nombre,
        p.stock as stock_tabla_producto,
        COALESCE(SUM(lp.cantidad_actual), 0) as stock_desde_lotes_activos,
        COUNT(lp.id_lote) as lotes_activos,
        CASE 
          WHEN p.stock = COALESCE(SUM(lp.cantidad_actual), 0) THEN 'SINCRONIZADO'
          ELSE 'INCONSISTENTE'
        END as estado
      FROM producto p
      LEFT JOIN lote_producto lp ON p.id_producto = lp.id_producto AND lp.activo = 1
      GROUP BY p.id_producto
      HAVING estado = 'INCONSISTENTE'
    `);

    const [productosInconsistentes] = productos;
    
    if (productosInconsistentes?.length > 0) {
      console.warn('⚠️ PRODUCTOS CON STOCK INCONSISTENTE DETECTADOS:');
      productosInconsistentes.forEach(p => {
        console.warn(`   - ${p.nombre}: Producto.stock=${p.stock_tabla_producto}, Lotes activos=${p.stock_desde_lotes_activos}`);
      });
    }

    res.json({
      productos_inconsistentes: productosInconsistentes || [],
      total_inconsistentes: productosInconsistentes?.length || 0,
      mensaje: productosInconsistentes?.length > 0 
        ? 'Se detectaron inconsistencias de stock' 
        : 'Stock sincronizado correctamente'
    });
  } catch (error) {
    console.error('Error verificando sincronización:', error);
    res.status(500).json({ error: error.message });
  }
};

// ============================================
// 🔍 VERIFICAR LOTES DE PRODUCTO
// ============================================
export const verificarLotesProducto = async (req, res) => {
  try {
    const { id_producto } = req.params;
    
    const [result] = await db.query(`
      SELECT 
        COUNT(*) as lotes_activos,
        COALESCE(SUM(cantidad_actual), 0) as stock_real,
        GROUP_CONCAT(
          CONCAT(numero_lote, ' (', cantidad_actual, ')') 
          SEPARATOR ', '
        ) as lotes_detalle
      FROM lote_producto 
      WHERE id_producto = ? AND activo = 1 AND cantidad_actual > 0
    `, [id_producto]);
    
    const [producto] = await db.query(`
      SELECT nombre, stock 
      FROM producto 
      WHERE id_producto = ?
    `, [id_producto]);
    
    res.json({
      id_producto: parseInt(id_producto),
      nombre_producto: producto[0]?.nombre || 'Desconocido',
      stock_tabla_producto: producto[0]?.stock || 0,
      stock_real: Number(result[0]?.stock_real) || 0,
      lotes_activos: Number(result[0]?.lotes_activos) || 0,
      lotes_detalle: result[0]?.lotes_detalle || 'Ninguno',
      sincronizado: (producto[0]?.stock || 0) === (Number(result[0]?.stock_real) || 0)
    });
  } catch (error) {
    console.error('Error verificando lotes del producto:', error);
    res.status(500).json({ error: error.message });
  }
};

// ============================================
// 🔍 OBTENER STOCK REAL PRODUCTO
// ============================================
export const obtenerStockRealProducto = async (req, res) => {
  try {
    const { id_producto } = req.params;
    
    const [result] = await db.query(`
      SELECT COALESCE(SUM(cantidad_actual), 0) as stock_real
      FROM lote_producto 
      WHERE id_producto = ? AND activo = 1 AND cantidad_actual > 0
    `, [id_producto]);
    
    const stockReal = Number(result[0]?.stock_real) || 0;
    
    res.json({
      id_producto: parseInt(id_producto),
      stock_real: stockReal
    });
  } catch (error) {
    console.error('Error obteniendo stock real:', error);
    res.status(500).json({ error: error.message });
  }
};

// ============================================
// 🔧 CORREGIR STOCK PRODUCTO
// ============================================
export const corregirStockProducto = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    
    const { id_producto } = req.params;
    
    const [producto] = await connection.query(
      'SELECT nombre, stock FROM producto WHERE id_producto = ?',
      [id_producto]
    );
    
    if (producto.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: "Producto no encontrado" });
    }

    const stockAnterior = producto[0].stock;
    
    const [lotesActivos] = await connection.query(`
      SELECT COALESCE(SUM(cantidad_actual), 0) as stock_real
      FROM lote_producto 
      WHERE id_producto = ? AND activo = 1
    `, [id_producto]);
    
    const stockReal = Number(lotesActivos[0]?.stock_real) || 0;
    const diferencia = stockReal - stockAnterior;

    if (diferencia === 0) {
      await connection.rollback();
      return res.json({ success: true, message: "El stock ya está sincronizado." });
    }
    
    await connection.query(
      'UPDATE producto SET stock = ? WHERE id_producto = ?',
      [stockReal, id_producto]
    );
    
    const id_usuario = req.user.id_usuario;
    await connection.query(`
      INSERT INTO movimiento_stock 
      (id_producto, tipo_movimiento, cantidad, descripcion, id_usuario)
      VALUES (?, 'ajuste', ?, ?, ?)
    `, [id_producto, diferencia, `Corrección automática de stock (${stockAnterior} -> ${stockReal})`, id_usuario]);
    
    await connection.commit();
    
    res.json({
      success: true,
      message: `Stock del producto "${producto[0]?.nombre}" corregido a ${stockReal} unidades`,
      id_producto: parseInt(id_producto),
      stock_corregido: stockReal
    });
  } catch (error) {
    await connection.rollback();
    console.error('Error corrigiendo stock:', error);
    res.status(500).json({ error: error.message });
  } finally {
    connection.release();
  }
};