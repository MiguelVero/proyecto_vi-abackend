// src/controllers/empresa.controller.js
import db from '../config/db.js';
import fs from 'fs';
import path from 'path';

// ✅ Función para convertir Punycode a Unicode en el dominio del email
function convertirEmailUnicode(email) {
    if (!email) return email;
    
    try {
        // Separar local y dominio
        const partes = email.split('@');
        if (partes.length !== 2) return email;
        
        const local = partes[0];
        let dominio = partes[1];
        
        // Si el dominio ya contiene 'xn--', convertirlo de vuelta a Unicode
        // Nota: Node.js no tiene un decodificador de Punycode nativo en el navegador
        // pero en el backend podemos usar el módulo 'punycode' que está deprecado
        // o simplemente confiar en que el email se guarde correctamente si configuramos charset
        
        // Mejor solución: Si el dominio tiene 'xn--', extraer el texto original
        // Pero esto es complejo, mejor prevenir la conversión
        return email;
    } catch (error) {
        console.error('Error procesando email:', error);
        return email;
    }
}

// Obtener configuración activa
export const getEmpresaConfig = async (req, res) => {
    try {
        const [config] = await db.execute(
            'SELECT * FROM empresa_config WHERE activo = 1 LIMIT 1'
        );
        
        if (config.length === 0) {
            return res.status(404).json({ error: 'Configuración no encontrada' });
        }
        
        res.json(config[0]);
    } catch (error) {
        console.error('❌ Error en getEmpresaConfig:', error);
        res.status(500).json({ error: error.message });
    }
};

// Actualizar configuración (texto)
export const updateEmpresaConfig = async (req, res) => {
    try {
        const { 
            nombre, ruc, eslogan, direccion, telefono, 
            logo_texto, web, email, nombre_sistema,
            logo_login, logo_navbar
        } = req.body;

        // Validaciones básicas
        if (!nombre || !ruc || !direccion) {
            return res.status(400).json({ 
                error: 'Nombre, RUC y dirección son obligatorios' 
            });
        }

        // ✅ LOG: Ver qué está llegando
        console.log('📧 Email recibido en backend:', email);
        console.log('📧 Email tipo:', typeof email);
        console.log('📧 Email caracteres:', [...email].map(c => c.charCodeAt(0)));

        // ✅ SOLUCIÓN: Usar una consulta parametrizada con el email en bruto
        // No hacer NINGUNA transformación
        const [result] = await db.execute(
            `UPDATE empresa_config 
             SET nombre = ?, ruc = ?, eslogan = ?, direccion = ?, 
                 telefono = ?, logo_texto = ?, web = ?, email = ?,
                 nombre_sistema = ?, logo_login = ?, logo_navbar = ?
             WHERE activo = 1`,
            [nombre, ruc, eslogan, direccion, telefono, logo_texto, web, email, 
             nombre_sistema, logo_login, logo_navbar]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Configuración no encontrada' });
        }

        // Obtener configuración actualizada
        const [config] = await db.execute(
            'SELECT * FROM empresa_config WHERE activo = 1 LIMIT 1'
        );

        // ✅ LOG: Ver qué se guardó
        console.log('📧 Email guardado en BD:', config[0]?.email);

        res.json({
            success: true,
            message: 'Configuración actualizada correctamente',
            config: config[0]
        });
    } catch (error) {
        console.error('❌ Error en updateEmpresaConfig:', error);
        res.status(500).json({ error: error.message });
    }
};

// Subir logo - (sin cambios, ya funciona)
export const uploadLogo = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No se subió ningún archivo' });
        }

        console.log('✅ ARCHIVO GUARDADO:');
        console.log('   - filename:', req.file.filename);
        console.log('   - path:', req.file.path);
        console.log('   - size:', req.file.size);
        
        const fileExists = fs.existsSync(req.file.path);
        console.log('   - existe?', fileExists);
        
        if (fileExists) {
            const stats = fs.statSync(req.file.path);
            console.log('   - stats:', stats);
        }

        const { tipo } = req.body;
        const filename = req.file.filename;
        const rutaRelativa = `uploads/logos/${filename}`;
        const campo = tipo === 'login' ? 'logo_login' : 'logo_navbar';
        
        await db.execute(
            `UPDATE empresa_config SET ${campo} = ? WHERE activo = 1`,
            [rutaRelativa]
        );

        console.log('✅ Logo guardado en BD con ruta:', rutaRelativa);

        res.json({
            success: true,
            message: 'Logo subido correctamente',
            ruta: rutaRelativa
        });
    } catch (error) {
        console.error('❌ Error al subir logo:', error);
        res.status(500).json({ 
            success: false,
            error: error.message 
        });
    }
};