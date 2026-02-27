// server.js - ПОЛНОСТЬЮ РАБОЧАЯ ВЕРСИЯ
const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcrypt');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const net = require('net');
require('dotenv').config();

const app = express();
const SALT_ROUNDS = 10;
const SESSION_SECRET = 'electroshield_secret_key_2026';

// Функция поиска свободного порта
function findFreePort(startPort = 3000) {
    return new Promise((resolve) => {
        const server = net.createServer();
        server.listen(startPort, () => {
            const port = server.address().port;
            server.close(() => resolve(port));
        });
        server.on('error', () => {
            findFreePort(startPort + 1).then(resolve);
        });
    });
}

// Конфигурация БД - ИСПРАВЛЕНО
const dbConfig = {
    host: 'cfif31.ru',
    port: 3306,
    database: 'ISPr25-24_LobanovYV_electroschield_bd', // или electroshield_db, если создали новую
    user: 'ISPr25-24_LobanovYV',
    password: 'ISPr25-24_LobanovYV',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    ssl: { rejectUnauthorized: false },
    connectTimeout: 10000
};

let pool = null;
let isConnected = false;
let currentPort = null;

// Подключение к MySQL
async function connectToMySQL() {
    try {
        console.log('🔄 Подключение к удалённому MySQL серверу...');
        console.log(`   Хост: ${dbConfig.host}`);
        console.log(`   База: ${dbConfig.database}`);
        console.log(`   Пользователь: ${dbConfig.user}`);
        
        pool = mysql.createPool(dbConfig);
        const connection = await pool.getConnection();
        
        console.log('✅ УСПЕШНО ПОДКЛЮЧЕНО К MySQL!');
        
        await checkAndCreateTables(connection);
        
        connection.release();
        isConnected = true;
        return true;
        
    } catch (error) {
        console.error('❌ НЕ УДАЛОСЬ ПОДКЛЮЧИТЬСЯ К MySQL:', error.message);
        console.error('   Проверьте доступность сервера и правильность учетных данных');
        process.exit(1);
    }
}

// Создание таблиц
async function checkAndCreateTables(connection) {
    try {
        console.log('📦 Проверка и создание таблиц...');
        
        // Таблица пользователей
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(50) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                email VARCHAR(100) UNIQUE NOT NULL,
                full_name VARCHAR(100) NOT NULL,
                phone VARCHAR(20),
                role ENUM('admin', 'manager', 'user') DEFAULT 'user',
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_login TIMESTAMP NULL
            )
        `);
        console.log('✅ Таблица users проверена');
        
        // Таблица категорий
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS categories (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        console.log('✅ Таблица categories проверена');
        
        // Таблица компонентов
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS components (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(200) NOT NULL,
                description TEXT,
                price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                category_id INT,
                power_rating VARCHAR(50),
                voltage VARCHAR(50),
                manufacturer VARCHAR(100),
                in_stock BOOLEAN DEFAULT TRUE,
                image_url VARCHAR(255),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
            )
        `);
        console.log('✅ Таблица components проверена');
        
        // Таблица услуг
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS services (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(200) NOT NULL,
                description TEXT,
                price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
                calculation_type ENUM('fixed', 'percentage') DEFAULT 'fixed',
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        console.log('✅ Таблица services проверена');
        
        // Таблица заказов - ИСПРАВЛЕНО (добавлены все поля)
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS orders (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_number VARCHAR(50) UNIQUE NOT NULL,
                user_id INT,
                customer_name VARCHAR(200) NOT NULL,
                customer_email VARCHAR(100),
                customer_phone VARCHAR(20),
                customer_address TEXT,
                delivery_method ENUM('pickup', 'delivery') DEFAULT 'pickup',
                delivery_address TEXT,
                payment_method ENUM('cash', 'card', 'invoice') DEFAULT 'cash',
                status ENUM('new', 'processing', 'confirmed', 'manufacturing', 'ready', 'delivered', 'completed', 'cancelled') DEFAULT 'new',
                priority ENUM('low', 'medium', 'high', 'urgent') DEFAULT 'medium',
                total_amount DECIMAL(10,2) DEFAULT 0.00,
                discount DECIMAL(10,2) DEFAULT 0.00,
                final_amount DECIMAL(10,2) DEFAULT 0.00,
                comments TEXT,
                manager_comments TEXT,
                manager_id INT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                completed_at TIMESTAMP NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE SET NULL
            )
        `);
        console.log('✅ Таблица orders проверена');
        
        // Таблица конфигураций
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS configurations (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id INT UNIQUE,
                config_name VARCHAR(200) NOT NULL,
                total_price DECIMAL(10,2) NOT NULL,
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
            )
        `);
        console.log('✅ Таблица configurations проверена');
        
        // Таблица конфигурация_компоненты
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS configuration_components (
                id INT AUTO_INCREMENT PRIMARY KEY,
                config_id INT,
                component_id INT,
                quantity INT DEFAULT 1,
                unit_price DECIMAL(10,2),
                total_price DECIMAL(10,2),
                FOREIGN KEY (config_id) REFERENCES configurations(id) ON DELETE CASCADE,
                FOREIGN KEY (component_id) REFERENCES components(id) ON DELETE CASCADE
            )
        `);
        console.log('✅ Таблица configuration_components проверена');
        
        // Таблица конфигурация_услуги
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS configuration_services (
                id INT AUTO_INCREMENT PRIMARY KEY,
                config_id INT,
                service_id INT,
                quantity INT DEFAULT 1,
                unit_price DECIMAL(10,2),
                total_price DECIMAL(10,2),
                FOREIGN KEY (config_id) REFERENCES configurations(id) ON DELETE CASCADE,
                FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
            )
        `);
        console.log('✅ Таблица configuration_services проверена');
        
        // Таблица истории
        await connection.execute(`
            CREATE TABLE IF NOT EXISTS order_history (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id INT,
                old_status VARCHAR(50),
                new_status VARCHAR(50),
                changed_by INT,
                comment TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
                FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
            )
        `);
        console.log('✅ Таблица order_history проверена');
        
        console.log('✅ Все таблицы успешно созданы/проверены');
        
        // Заполняем начальными данными
        await seedInitialData(connection);
        
    } catch (error) {
        console.error('❌ Ошибка при создании таблиц:', error.message);
        throw error;
    }
}

// Заполнение начальными данными
async function seedInitialData(connection) {
    try {
        console.log('📦 Проверка наличия начальных данных...');
        
        // Проверяем наличие администратора
        const [admin] = await connection.execute('SELECT * FROM users WHERE username = "admin"');
        if (admin.length === 0) {
            console.log('   Создаю администратора...');
            const adminPass = await bcrypt.hash('admin123', SALT_ROUNDS);
            await connection.execute(`
                INSERT INTO users (username, password, email, full_name, phone, role, is_active) VALUES
                ('admin', ?, 'admin@electroshield.ru', 'Администратор', '+7 (846) 123-45-67', 'admin', TRUE)
            `, [adminPass]);
            console.log('   ✅ Администратор создан (admin/admin123)');
        }
        
        // Проверяем наличие категорий
        const [categories] = await connection.execute('SELECT COUNT(*) as count FROM categories');
        if (categories[0].count === 0) {
            console.log('   Создаю категории...');
            await connection.execute(`
                INSERT INTO categories (name, description) VALUES
                ('Вводно-распределительные устройства', 'Устройства для ввода и распределения электроэнергии'),
                ('Силовые щиты', 'Щиты для распределения силовой нагрузки'),
                ('Щиты освещения', 'Щиты управления освещением'),
                ('Автоматические выключатели', 'Защитные устройства'),
                ('Устройства защитного отключения', 'УЗО для защиты от токов утечки'),
                ('Контакторы и пускатели', 'Устройства управления нагрузкой'),
                ('Шкафы и корпуса', 'Корпуса для оборудования')
            `);
            console.log('   ✅ Категории созданы');
        }
        
        // Проверяем наличие компонентов
        const [components] = await connection.execute('SELECT COUNT(*) as count FROM components');
        if (components[0].count === 0) {
            console.log('   Создаю компоненты...');
            await connection.execute(`
                INSERT INTO components (name, description, price, category_id, manufacturer, in_stock) VALUES
                ('Щит ВРУ-1', 'Вводно-распределительное устройство на 250А', 45000.00, 1, 'Электрощит-Самара', TRUE),
                ('Щит силовой ШР-11', 'Силовой распределительный щит на 12 групп', 32000.00, 2, 'Электрощит-Самара', TRUE),
                ('Щит освещения ЩО-31', 'Щит освещения на 6 групп', 18500.00, 3, 'Электрощит-Самара', TRUE),
                ('Автомат ABB S203 C25', 'Автоматический выключатель 25А', 1850.00, 4, 'ABB', TRUE),
                ('Автомат ABB S203 C40', 'Автоматический выключатель 40А', 2100.00, 4, 'ABB', TRUE),
                ('УЗО ABB F202 AC-40/0.03', 'Устройство защитного отключения 40А', 3200.00, 5, 'ABB', TRUE),
                ('Контактор ABB ESB24-40', 'Контактор 40А', 4500.00, 6, 'ABB', TRUE),
                ('Шкаф настенный 800x600x250', 'Металлический шкаф', 12000.00, 7, 'Электрощит-Самара', TRUE)
            `);
            console.log('   ✅ Компоненты созданы');
        }
        
        // Проверяем наличие услуг
        const [services] = await connection.execute('SELECT COUNT(*) as count FROM services');
        if (services[0].count === 0) {
            console.log('   Создаю услуги...');
            await connection.execute(`
                INSERT INTO services (name, description, price, calculation_type, is_active) VALUES
                ('Проектирование', 'Разработка проектной документации', 15000.00, 'fixed', TRUE),
                ('Монтаж', 'Установка и подключение оборудования', 20000.00, 'fixed', TRUE),
                ('Пусконаладка', 'Пуско-наладочные работы', 18000.00, 'fixed', TRUE),
                ('Доставка по городу', 'Доставка по Самаре', 5000.00, 'fixed', TRUE),
                ('Сервисное обслуживание', 'Годовое обслуживание', 12000.00, 'fixed', TRUE)
            `);
            console.log('   ✅ Услуги созданы');
        }
        
        console.log('✅ Все начальные данные загружены');
        
    } catch (error) {
        console.error('❌ Ошибка при загрузке начальных данных:', error.message);
    }
}

// Настройка сессий
app.use(cors({
    origin: true,
    credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname)));

app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 1000 * 60 * 60 * 24,
        httpOnly: true
    }
}));

// Мидлвар для проверки авторизации
function isAuthenticated(req, res, next) {
    if (req.session.userId) {
        return next();
    }
    res.status(401).json({ success: false, message: 'Необходима авторизация' });
}

// Мидлвар для проверки роли менеджера или админа
function isManagerOrAdmin(req, res, next) {
    if (req.session.userId && (req.session.userRole === 'manager' || req.session.userRole === 'admin')) {
        return next();
    }
    res.status(403).json({ success: false, message: 'Недостаточно прав' });
}

// Мидлвар для проверки роли администратора
function isAdmin(req, res, next) {
    if (req.session.userId && req.session.userRole === 'admin') {
        return next();
    }
    res.status(403).json({ success: false, message: 'Требуются права администратора' });
}

// ============ API МАРШРУТЫ ============

// Проверка подключения
app.get('/api/test', async (req, res) => {
    try {
        const connection = await pool.getConnection();
        const [result] = await connection.execute('SELECT 1 as test');
        connection.release();
        
        res.json({
            success: true,
            message: 'Сервер работает, подключение к БД активно',
            database: {
                connected: true,
                name: dbConfig.database,
                host: dbConfig.host
            },
            session: req.session.userId ? true : false,
            user: req.session.userName || null
        });
    } catch (error) {
        res.json({
            success: false,
            message: 'Ошибка подключения к БД',
            error: error.message
        });
    }
});

// РЕГИСТРАЦИЯ
app.post('/api/register', async (req, res) => {
    try {
        const { username, password, email, full_name, phone } = req.body;
        
        if (!username || !password || !email || !full_name) {
            return res.status(400).json({
                success: false,
                message: 'Заполните все обязательные поля'
            });
        }
        
        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Пароль должен быть не менее 6 символов'
            });
        }
        
        const connection = await pool.getConnection();
        
        const [existing] = await connection.execute(
            'SELECT id FROM users WHERE username = ? OR email = ?',
            [username, email]
        );
        
        if (existing.length > 0) {
            connection.release();
            return res.status(400).json({
                success: false,
                message: 'Пользователь с таким именем или email уже существует'
            });
        }
        
        const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
        
        const [result] = await connection.execute(
            `INSERT INTO users (username, password, email, full_name, phone, role, is_active) 
             VALUES (?, ?, ?, ?, ?, 'user', TRUE)`,
            [username, hashedPassword, email, full_name, phone || null]
        );
        
        connection.release();
        
        res.json({
            success: true,
            message: 'Регистрация успешна! Теперь вы можете войти.',
            userId: result.insertId
        });
        
    } catch (error) {
        console.error('Ошибка регистрации:', error);
        res.status(500).json({
            success: false,
            message: 'Ошибка при регистрации: ' + error.message
        });
    }
});

// АВТОРИЗАЦИЯ
app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        
        if (!username || !password) {
            return res.status(400).json({
                success: false,
                message: 'Введите имя пользователя и пароль'
            });
        }
        
        const connection = await pool.getConnection();
        
        const [users] = await connection.execute(
            'SELECT * FROM users WHERE username = ?',
            [username]
        );
        
        if (users.length === 0) {
            connection.release();
            return res.json({ 
                success: false, 
                message: 'Неверное имя пользователя или пароль' 
            });
        }
        
        const user = users[0];
        
        if (user.is_active === 0) {
            connection.release();
            return res.json({ 
                success: false, 
                message: 'Ваш аккаунт заблокирован' 
            });
        }
        
        let validPassword = false;
        try {
            validPassword = await bcrypt.compare(password, user.password);
        } catch (e) {
            console.error('Ошибка сравнения паролей:', e);
            connection.release();
            return res.json({ 
                success: false, 
                message: 'Ошибка при проверке пароля' 
            });
        }
        
        if (!validPassword) {
            connection.release();
            return res.json({ 
                success: false, 
                message: 'Неверное имя пользователя или пароль' 
            });
        }
        
        await connection.execute(
            'UPDATE users SET last_login = NOW() WHERE id = ?',
            [user.id]
        );
        
        req.session.userId = user.id;
        req.session.userName = user.full_name;
        req.session.userRole = user.role;
        
        connection.release();
        
        res.json({
            success: true,
            message: 'Вход выполнен успешно',
            user: {
                id: user.id,
                username: user.username,
                full_name: user.full_name,
                email: user.email,
                phone: user.phone,
                role: user.role
            }
        });
        
    } catch (error) {
        console.error('Ошибка авторизации:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Ошибка при авторизации: ' + error.message 
        });
    }
});

// Выход
app.post('/api/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ 
                success: false, 
                message: 'Ошибка при выходе' 
            });
        }
        res.clearCookie('connect.sid');
        res.json({ 
            success: true, 
            message: 'Выход выполнен успешно' 
        });
    });
});

// Текущий пользователь
app.get('/api/me', async (req, res) => {
    if (!req.session.userId) {
        return res.json({ 
            success: false, 
            authenticated: false 
        });
    }
    
    try {
        const connection = await pool.getConnection();
        
        const [users] = await connection.execute(
            'SELECT id, username, email, full_name, phone, role FROM users WHERE id = ?',
            [req.session.userId]
        );
        
        connection.release();
        
        if (users.length === 0) {
            return res.json({ 
                success: false, 
                authenticated: false 
            });
        }
        
        res.json({
            success: true,
            authenticated: true,
            user: users[0]
        });
        
    } catch (error) {
        console.error('Ошибка получения пользователя:', error);
        res.json({ 
            success: false, 
            authenticated: false 
        });
    }
});

// Категории
app.get('/api/categories', async (req, res) => {
    try {
        const connection = await pool.getConnection();
        const [rows] = await connection.execute('SELECT * FROM categories ORDER BY name');
        connection.release();
        res.json(rows);
    } catch (error) {
        console.error('Ошибка загрузки категорий:', error);
        res.status(500).json([]);
    }
});

// Компоненты
app.get('/api/components', async (req, res) => {
    try {
        const { category_id, search } = req.query;
        
        let sql = 'SELECT c.*, cat.name as category_name FROM components c LEFT JOIN categories cat ON c.category_id = cat.id WHERE 1=1';
        const params = [];
        
        if (category_id) {
            sql += ' AND c.category_id = ?';
            params.push(category_id);
        }
        
        if (search) {
            sql += ' AND (c.name LIKE ? OR c.description LIKE ? OR c.manufacturer LIKE ?)';
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam, searchParam);
        }
        
        sql += ' ORDER BY c.name';
        
        const connection = await pool.getConnection();
        const [rows] = await connection.execute(sql, params);
        connection.release();
        
        res.json(rows);
    } catch (error) {
        console.error('Ошибка загрузки компонентов:', error);
        res.status(500).json([]);
    }
});

// Услуги
app.get('/api/services', async (req, res) => {
    try {
        const connection = await pool.getConnection();
        
        try {
            const [rows] = await connection.execute('SELECT * FROM services WHERE is_active = TRUE ORDER BY name');
            connection.release();
            res.json(rows);
        } catch (e) {
            const [rows] = await connection.execute('SELECT * FROM services ORDER BY name');
            connection.release();
            res.json(rows);
        }
    } catch (error) {
        console.error('Ошибка загрузки услуг:', error);
        res.status(500).json([]);
    }
});

// СОЗДАНИЕ ЗАКАЗА - ИСПРАВЛЕНО
app.post('/api/orders', isAuthenticated, async (req, res) => {
    try {
        const { 
            customer_name, 
            customer_email, 
            customer_phone,
            customer_address,
            delivery_method,
            delivery_address,
            payment_method,
            config_name, 
            components, 
            services, 
            total_amount, 
            comments 
        } = req.body;
        
        console.log('📦 Получен запрос на создание заказа:', {
            customer_name,
            customer_address,
            delivery_method,
            payment_method,
            components: components?.length,
            services: services?.length,
            total_amount
        });
        
        if (!customer_name) {
            return res.status(400).json({ 
                success: false, 
                message: 'Укажите имя заказчика' 
            });
        }
        
        if (!components || components.length === 0) {
            return res.status(400).json({ 
                success: false, 
                message: 'Добавьте хотя бы один компонент' 
            });
        }
        
        const connection = await pool.getConnection();
        
        try {
            const [userCheck] = await connection.execute(
                'SELECT id FROM users WHERE id = ?',
                [req.session.userId]
            );
            
            if (userCheck.length === 0) {
                connection.release();
                return res.status(400).json({
                    success: false,
                    message: 'Пользователь не найден в базе данных'
                });
            }
            
            const orderNumber = `ORD-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
            const final_amount = total_amount || 0;
            
            // Создаем заказ со всеми полями
            const [orderResult] = await connection.execute(
                `INSERT INTO orders 
                 (order_number, user_id, customer_name, customer_email, customer_phone, 
                  customer_address, delivery_method, delivery_address, payment_method,
                  total_amount, final_amount, comments, status, created_at) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', NOW())`,
                [
                    orderNumber, 
                    req.session.userId, 
                    customer_name, 
                    customer_email || null, 
                    customer_phone || null,
                    customer_address || null,
                    delivery_method || 'pickup', 
                    delivery_address || null,
                    payment_method || 'cash', 
                    final_amount, 
                    final_amount, 
                    comments || null
                ]
            );
            
            const orderId = orderResult.insertId;
            console.log(`✅ Заказ создан с ID: ${orderId}, номер: ${orderNumber}`);
            
            const [configResult] = await connection.execute(
                `INSERT INTO configurations 
                 (order_id, config_name, total_price, description, created_at) 
                 VALUES (?, ?, ?, ?, NOW())`,
                [orderId, config_name || 'Основная конфигурация', final_amount, comments || null]
            );
            
            const configId = configResult.insertId;
            
            let componentsTotal = 0;
            for (const comp of components) {
                const compTotal = comp.price * (comp.quantity || 1);
                componentsTotal += compTotal;
                await connection.execute(
                    `INSERT INTO configuration_components 
                     (config_id, component_id, quantity, unit_price, total_price) 
                     VALUES (?, ?, ?, ?, ?)`,
                    [configId, comp.id, comp.quantity || 1, comp.price, compTotal]
                );
            }
            
            let servicesTotal = 0;
            if (services && services.length > 0) {
                for (const serv of services) {
                    const servTotal = serv.price * (serv.quantity || 1);
                    servicesTotal += servTotal;
                    await connection.execute(
                        `INSERT INTO configuration_services 
                         (config_id, service_id, quantity, unit_price, total_price) 
                         VALUES (?, ?, ?, ?, ?)`,
                        [configId, serv.id, serv.quantity || 1, serv.price, servTotal]
                    );
                }
            }
            
            console.log(`   Компоненты: ${componentsTotal} руб., Услуги: ${servicesTotal} руб., Итого: ${final_amount} руб.`);
            
            await connection.execute(
                `INSERT INTO order_history (order_id, new_status, changed_by, comment, created_at) 
                 VALUES (?, 'new', ?, 'Заказ создан', NOW())`,
                [orderId, req.session.userId]
            );
            
            connection.release();
            
            res.json({
                success: true,
                message: 'Заказ успешно создан',
                orderId: orderId,
                orderNumber: orderNumber
            });
            
        } catch (error) {
            connection.release();
            console.error('❌ Ошибка БД при создании заказа:', error);
            res.status(500).json({ 
                success: false, 
                message: 'Ошибка базы данных: ' + error.message 
            });
        }
        
    } catch (error) {
        console.error('❌ Критическая ошибка:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Ошибка сервера: ' + error.message 
        });
    }
});

// Получение заказов пользователя
app.get('/api/my-orders', isAuthenticated, async (req, res) => {
    try {
        const connection = await pool.getConnection();
        
        let query = '';
        let params = [];
        
        if (req.session.userRole === 'admin' || req.session.userRole === 'manager') {
            query = `
                SELECT o.*, u.full_name as user_name,
                       (SELECT COUNT(*) FROM configuration_components cc 
                        JOIN configurations c ON cc.config_id = c.id 
                        WHERE c.order_id = o.id) as components_count
                FROM orders o
                LEFT JOIN users u ON o.user_id = u.id
                ORDER BY o.created_at DESC
            `;
        } else {
            query = `
                SELECT o.*, 
                       (SELECT COUNT(*) FROM configuration_components cc 
                        JOIN configurations c ON cc.config_id = c.id 
                        WHERE c.order_id = o.id) as components_count
                FROM orders o
                WHERE o.user_id = ?
                ORDER BY o.created_at DESC
            `;
            params = [req.session.userId];
        }
        
        const [orders] = await connection.execute(query, params);
        connection.release();
        
        res.json(orders);
        
    } catch (error) {
        console.error('Ошибка получения заказов:', error);
        res.status(500).json([]);
    }
});

// Получение конкретного заказа
app.get('/api/orders/:id', isAuthenticated, async (req, res) => {
    try {
        const orderId = req.params.id;
        const connection = await pool.getConnection();
        
        const [orders] = await connection.execute(`
            SELECT o.*, u.full_name as user_name, u.email as user_email,
                   m.full_name as manager_name
            FROM orders o
            LEFT JOIN users u ON o.user_id = u.id
            LEFT JOIN users m ON o.manager_id = m.id
            WHERE o.id = ?
        `, [orderId]);
        
        if (orders.length === 0) {
            connection.release();
            return res.status(404).json({ 
                success: false, 
                message: 'Заказ не найден' 
            });
        }
        
        const order = orders[0];
        
        if (req.session.userRole !== 'admin' && 
            req.session.userRole !== 'manager' && 
            order.user_id !== req.session.userId) {
            connection.release();
            return res.status(403).json({ 
                success: false, 
                message: 'Доступ запрещен' 
            });
        }
        
        const [configs] = await connection.execute(
            'SELECT * FROM configurations WHERE order_id = ?',
            [orderId]
        );
        
        let config = null;
        let components = [];
        let services = [];
        
        if (configs.length > 0) {
            config = configs[0];
            
            const [compRows] = await connection.execute(`
                SELECT cc.*, c.name, c.description, c.manufacturer, c.power_rating, c.voltage
                FROM configuration_components cc
                JOIN components c ON cc.component_id = c.id
                WHERE cc.config_id = ?
            `, [config.id]);
            
            components = compRows;
            
            const [servRows] = await connection.execute(`
                SELECT cs.*, s.name, s.description
                FROM configuration_services cs
                JOIN services s ON cs.service_id = s.id
                WHERE cs.config_id = ?
            `, [config.id]);
            
            services = servRows;
        }
        
        const [history] = await connection.execute(`
            SELECT h.*, u.full_name as changed_by_name
            FROM order_history h
            LEFT JOIN users u ON h.changed_by = u.id
            WHERE h.order_id = ?
            ORDER BY h.created_at DESC
        `, [orderId]);
        
        connection.release();
        
        res.json({
            success: true,
            order,
            config,
            components,
            services,
            history
        });
        
    } catch (error) {
        console.error('Ошибка получения заказа:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Ошибка при получении заказа' 
        });
    }
});

// Обновление статуса заказа (только для менеджера/админа)
app.put('/api/orders/:id/status', isManagerOrAdmin, async (req, res) => {
    try {
        const orderId = req.params.id;
        const { status, comment } = req.body;
        
        const validStatuses = ['new', 'processing', 'confirmed', 'manufacturing', 'ready', 'delivered', 'completed', 'cancelled'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: 'Некорректный статус'
            });
        }
        
        const connection = await pool.getConnection();
        await connection.beginTransaction();
        
        try {
            const [orders] = await connection.execute(
                'SELECT status, user_id, order_number FROM orders WHERE id = ?',
                [orderId]
            );
            
            if (orders.length === 0) {
                await connection.rollback();
                connection.release();
                return res.status(404).json({ 
                    success: false, 
                    message: 'Заказ не найден' 
                });
            }
            
            const oldStatus = orders[0].status;
            
            await connection.execute(
                'UPDATE orders SET status = ?, manager_id = ?, updated_at = NOW() WHERE id = ?',
                [status, req.session.userId, orderId]
            );
            
            if (status === 'completed') {
                await connection.execute(
                    'UPDATE orders SET completed_at = NOW() WHERE id = ?',
                    [orderId]
                );
            }
            
            await connection.execute(
                `INSERT INTO order_history (order_id, old_status, new_status, changed_by, comment) 
                 VALUES (?, ?, ?, ?, ?)`,
                [orderId, oldStatus, status, req.session.userId, comment || null]
            );
            
            await connection.commit();
            connection.release();
            
            res.json({
                success: true,
                message: 'Статус заказа обновлен'
            });
            
        } catch (error) {
            await connection.rollback();
            connection.release();
            throw error;
        }
        
    } catch (error) {
        console.error('Ошибка обновления статуса:', error);
        res.status(500).json({
            success: false,
            message: 'Ошибка при обновлении статуса'
        });
    }
});

// Получение всех пользователей (только для админа)
app.get('/api/users', isAdmin, async (req, res) => {
    try {
        const connection = await pool.getConnection();
        
        const [users] = await connection.execute(`
            SELECT id, username, email, full_name, phone, role, is_active, 
                   DATE_FORMAT(created_at, '%d.%m.%Y') as created_at,
                   DATE_FORMAT(last_login, '%d.%m.%Y %H:%i') as last_login
            FROM users 
            ORDER BY created_at DESC
        `);
        
        connection.release();
        
        res.json(users);
    } catch (error) {
        console.error('Ошибка получения пользователей:', error);
        res.status(500).json([]);
    }
});

// Статистика
app.get('/api/stats', async (req, res) => {
    try {
        const connection = await pool.getConnection();
        
        const [orderCount] = await connection.execute('SELECT COUNT(*) as count FROM orders');
        const [newOrders] = await connection.execute('SELECT COUNT(*) as count FROM orders WHERE status = "new"');
        const [processingOrders] = await connection.execute('SELECT COUNT(*) as count FROM orders WHERE status = "processing"');
        const [completedOrders] = await connection.execute('SELECT COUNT(*) as count FROM orders WHERE status = "completed"');
        const [componentCount] = await connection.execute('SELECT COUNT(*) as count FROM components');
        const [revenue] = await connection.execute('SELECT SUM(final_amount) as total FROM orders WHERE status = "completed"');
        
        connection.release();
        
        res.json({
            totalOrders: orderCount[0].count,
            newOrders: newOrders[0].count,
            processingOrders: processingOrders[0].count,
            completedOrders: completedOrders[0].count,
            totalComponents: componentCount[0].count,
            totalRevenue: revenue[0].total || 0
        });
    } catch (error) {
        console.error('Ошибка статистики:', error);
        res.json({
            totalOrders: 0,
            newOrders: 0,
            processingOrders: 0,
            completedOrders: 0,
            totalComponents: 0,
            totalRevenue: 0
        });
    }
});

// Поддержка старого endpoint /api/requests (для совместимости)
app.post('/api/requests', isAuthenticated, async (req, res) => {
    // Перенаправляем на /api/orders
    const { customer_name, customer_email, customer_phone, config_name, components, services, total_amount, comments } = req.body;
    
    const orderData = {
        customer_name,
        customer_email,
        customer_phone,
        customer_address: '',
        delivery_method: 'pickup',
        delivery_address: '',
        payment_method: 'cash',
        config_name,
        components,
        services,
        total_amount,
        comments
    };
    
    // Создаем новый запрос к /api/orders
    const connection = await pool.getConnection();
    
    try {
        const orderNumber = `ORD-${Date.now()}`;
        const final_amount = total_amount || 0;
        
        const [orderResult] = await connection.execute(
            `INSERT INTO orders 
             (order_number, user_id, customer_name, customer_email, customer_phone, 
              total_amount, final_amount, comments, status, created_at) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', NOW())`,
            [
                orderNumber, 
                req.session.userId, 
                customer_name, 
                customer_email || null, 
                customer_phone || null,
                final_amount, 
                final_amount, 
                comments || null
            ]
        );
        
        const orderId = orderResult.insertId;
        
        const [configResult] = await connection.execute(
            `INSERT INTO configurations (order_id, config_name, total_price, description, created_at) 
             VALUES (?, ?, ?, ?, NOW())`,
            [orderId, config_name || 'Основная конфигурация', final_amount, comments || null]
        );
        
        const configId = configResult.insertId;
        
        for (const comp of components) {
            await connection.execute(
                `INSERT INTO configuration_components (config_id, component_id, quantity, unit_price, total_price) 
                 VALUES (?, ?, ?, ?, ?)`,
                [configId, comp.id, comp.quantity || 1, comp.price, comp.price * (comp.quantity || 1)]
            );
        }
        
        if (services && services.length > 0) {
            for (const serv of services) {
                await connection.execute(
                    `INSERT INTO configuration_services (config_id, service_id, quantity, unit_price, total_price) 
                     VALUES (?, ?, ?, ?, ?)`,
                    [configId, serv.id, serv.quantity || 1, serv.price, serv.price * (serv.quantity || 1)]
                );
            }
        }
        
        connection.release();
        
        res.json({
            success: true,
            message: 'Заказ успешно создан',
            orderId: orderId,
            orderNumber: orderNumber
        });
        
    } catch (error) {
        connection.release();
        console.error('Ошибка при создании заказа через /api/requests:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Ошибка при создании заказа: ' + error.message 
        });
    }
});

// Запуск сервера
async function startServer() {
    try {
        console.clear();
        console.log('='.repeat(70));
        console.log('🏭 КОНФИГУРАТОР ЩИТОВОГО ОБОРУДОВАНИЯ');
        console.log('📋 АО "Электрощит-Самара"');
        console.log('='.repeat(70));
        
        currentPort = await findFreePort(3001);
        console.log(`🔍 Найден свободный порт: ${currentPort}`);
        
        console.log('\n🔄 Подключение к базе данных...');
        await connectToMySQL();
        
        app.listen(currentPort, () => {
            console.log('\n' + '='.repeat(70));
            console.log(`🚀 СЕРВЕР ЗАПУЩЕН НА ПОРТУ: ${currentPort}`);
            console.log('='.repeat(70));
            console.log(`🌐 ГЛАВНАЯ:        http://localhost:${currentPort}`);
            console.log(`📊 АДМИН-ПАНЕЛЬ:   http://localhost:${currentPort}/admin.html`);
            console.log(`📦 МОИ ЗАКАЗЫ:     http://localhost:${currentPort}/orders.html`);
            console.log('='.repeat(70));
            console.log('🔑 ТЕСТОВЫЙ АДМИН:');
            console.log('   admin / admin123');
            console.log('='.repeat(70));
            console.log('📋 РЕГИСТРАЦИЯ:');
            console.log('   Новые пользователи могут зарегистрироваться через форму входа');
            console.log('='.repeat(70));
        });
        
    } catch (error) {
        console.error('❌ Ошибка запуска сервера:', error);
        process.exit(1);
    }
}

process.on('SIGINT', () => {
    console.log('\n\n🛑 Остановка сервера...');
    if (pool && typeof pool.end === 'function') {
        pool.end();
    }
    process.exit(0);
});

startServer();