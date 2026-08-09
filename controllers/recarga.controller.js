// backend_dsi6/src/controllers/recarga.controller.js
// src/controllers/recarga.controller.js
import db from '../config/db.js';

// ============================================
// 📥 REGISTRAR NUEVA RECARGA
// ============================================
export const registrarRecarga = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const { id_cliente, id_producto, cantidad, total, id_metodo_pago, notas } = req.body;
    const id_usuario = req.user.id_usuario;

    console.log('📦 DATOS RECARGA RECIBIDOS:', { 
      id_cliente, id_producto, cantidad, total, id_metodo_pago 
    });

    // ===== 1. VALIDAR CLIENTE =====
    const [cliente] = await connection.execute(`
      SELECT c.id_cliente, p.nombre_completo, p.telefono 
      FROM cliente c 
      JOIN persona p ON c.id_persona = p.id_persona 
      WHERE c.id_cliente = ? AND c.activo = 1
    `, [id_cliente]);

    if (cliente.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    const nombreCliente = cliente[0].nombre_completo;
    const telefonoCliente = cliente[0].telefono;

    // ===== 2. VALIDAR PRODUCTO =====
    const [producto] = await connection.execute(`
      SELECT id_producto, nombre, precio, stock 
      FROM producto 
      WHERE id_producto = ? AND activo = 1
    `, [id_producto]);

    if (producto.length === 0) {
      await connection.rollback();
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    // ===== 3. OBTENER FECHA Y HORA PERÚ =====
    const ahora = new Date();
    const fechaStr = ahora.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
    const horaStr = ahora.toLocaleTimeString('en-US', { 
      timeZone: 'America/Lima',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });

    // ===== 4. CREAR VENTA (ESTADO PAGADO = 7) =====
    const [result] = await connection.execute(`
      INSERT INTO venta (
        id_cliente, fecha, hora, total, id_metodo_pago, id_estado_venta,
        id_vendedor, notas, tipo_comprobante_solicitado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SIN_COMPROBANTE')
    `, [id_cliente, fechaStr, horaStr, total, id_metodo_pago, 7, id_usuario, notas || 'Recarga de bidones']);

    const id_venta = result.insertId;

    // ===== 5. CREAR DETALLE DE VENTA =====
    await connection.execute(`
      INSERT INTO venta_detalle (id_venta, id_producto, cantidad, precio_unitario)
      VALUES (?, ?, ?, ?)
    `, [id_venta, id_producto, cantidad, producto[0].precio]);

    // ===== 6. ✅ NO ACTUALIZAR STOCK =====
    // Los productos de recarga tienen stock 99999 (ilimitado)
    // No es necesario actualizar el stock

    await connection.commit();

    console.log(`✅ Recarga #${id_venta} registrada: ${cantidad} unidades para ${nombreCliente}`);

    // ===== 7. RESPONDER =====
    res.status(201).json({
      success: true,
      message: 'Recarga registrada correctamente',
      recarga: {
        id_venta,
        id_cliente,
        id_producto,
        cantidad,
        total,
        id_metodo_pago,
        fecha: fechaStr,
        hora: horaStr,
        estado: 'PAGADO',
        cliente: nombreCliente,
        telefono: telefonoCliente,
        producto: producto[0].nombre
      }
    });

  } catch (error) {
    await connection.rollback();
    console.error('❌ Error registrando recarga:', error);
    res.status(500).json({ 
      error: error.message || 'Error al registrar la recarga' 
    });
  } finally {
    connection.release();
  }
};

// ============================================
// 📋 OBTENER HISTORIAL DE RECARGAS
// ============================================
export const getHistorialRecargas = async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT 
        v.id_venta,
        v.fecha,
        v.hora,
        v.total,
        v.id_metodo_pago,
        mp.metodo_pago as metodo_pago_texto,
        p.nombre_completo as cliente,
        p.telefono,
        pr.nombre as producto,
        vd.cantidad,
        v.notas
      FROM venta v
      JOIN venta_detalle vd ON v.id_venta = vd.id_venta
      JOIN producto pr ON vd.id_producto = pr.id_producto
      JOIN cliente c ON v.id_cliente = c.id_cliente
      JOIN persona p ON c.id_persona = p.id_persona
      JOIN metodo_pago mp ON v.id_metodo_pago = mp.id_metodo_pago
      WHERE v.tipo_comprobante_solicitado = 'SIN_COMPROBANTE'
        AND v.id_estado_venta = 7
        AND v.id_repartidor IS NULL
        AND v.notas LIKE '%Recarga%'
      ORDER BY v.fecha_creacion DESC
    `);

    res.json(rows);
  } catch (error) {
    console.error('Error obteniendo historial:', error);
    res.status(500).json({ error: error.message });
  }
};

// ============================================
// 📅 OBTENER RECARGAS DEL DÍA
// ============================================
export const getRecargasHoy = async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT 
        v.id_venta,
        v.fecha,
        v.hora,
        v.total,
        v.id_metodo_pago,
        mp.metodo_pago as metodo_pago_texto,
        p.nombre_completo as cliente,
        p.telefono,
        pr.nombre as producto,
        vd.cantidad
      FROM venta v
      JOIN venta_detalle vd ON v.id_venta = vd.id_venta
      JOIN producto pr ON vd.id_producto = pr.id_producto
      JOIN cliente c ON v.id_cliente = c.id_cliente
      JOIN persona p ON c.id_persona = p.id_persona
      JOIN metodo_pago mp ON v.id_metodo_pago = mp.id_metodo_pago
      WHERE v.tipo_comprobante_solicitado = 'SIN_COMPROBANTE'
        AND v.id_estado_venta = 7
        AND v.id_repartidor IS NULL
        AND v.notas LIKE '%Recarga%'
        AND DATE(v.fecha) = CURDATE()
      ORDER BY v.fecha_creacion DESC
    `);

    res.json(rows);
  } catch (error) {
    console.error('Error obteniendo recargas del día:', error);
    res.status(500).json({ error: error.message });
  }
};
// ============================================
// ❌ CANCELAR RECARGA
// ============================================
export const cancelarRecarga = async (req, res) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const { id } = req.params;
    const { motivo } = req.body;
    const id_usuario = req.user.id_usuario;

    // Verificar que la venta existe y está en estado pendiente
    const [ventas] = await connection.execute(`
      SELECT id_venta, id_estado_venta, transaction_id_yape
      FROM venta 
      WHERE id_venta = ? AND (id_estado_venta = 1 OR id_estado_venta = 4)
    `, [id]);

    if (ventas.length === 0) {
      await connection.rollback();
      return res.status(404).json({ 
        error: 'Venta no encontrada o ya procesada' 
      });
    }

    const venta = ventas[0];

    if (venta.transaction_id_yape) {
      await connection.rollback();
      return res.status(400).json({ 
        error: 'No se puede cancelar una venta ya pagada con Yape' 
      });
    }

    // Cancelar la venta
    await connection.execute(`
      UPDATE venta 
      SET id_estado_venta = 8, 
          notas = CONCAT(notas, ' - CANCELADA: ', ?),
          fecha_actualizacion = NOW()
      WHERE id_venta = ?
    `, [motivo, id]);

    await connection.commit();

    console.log(`✅ Venta #${id} cancelada por: ${motivo}`);

    res.json({
      success: true,
      message: 'Venta cancelada correctamente',
      id_venta: parseInt(id)
    });

  } catch (error) {
    await connection.rollback();
    console.error('Error cancelando recarga:', error);
    res.status(500).json({ 
      error: error.message || 'Error al cancelar la recarga' 
    });
  } finally {
    connection.release();
  }
};