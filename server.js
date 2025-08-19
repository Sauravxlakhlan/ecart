const express = require('express')
const session = require('express-session')
const fs = require('fs')
const path = require('path')
const bodyParser = require('body-parser')
const multer = require('multer')
const Razorpay = require('razorpay')
const nodemailer = require('nodemailer')
const app = express()

app.use(bodyParser.json())
app.use(bodyParser.urlencoded({ extended: false }))
app.use(express.static('public'))
app.set('view engine', 'ejs')
app.use(session({ secret: 'simple-key', resave: false, saveUninitialized: true }))
app.set('view engine', 'ejs')
app.set('views', path.join(__dirname, 'views'))


const razorpay = new Razorpay({
  key_id: 'rzp_test_R5JZxck5V5VY2g',
  key_secret: 'GxAOWXo4vgxobDfFp1mKe93L'
})

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'sauravlakhlan54@gmail.com',
    pass: 'kwjf jmjk opia xycw'
  }
})

const USERS_FILE = path.join(__dirname, 'data', 'users.json')
const PRODUCTS_FILE = path.join(__dirname, 'data', 'products.json')
const ORDERS_FILE = path.join(__dirname, 'data', 'orders.json')

if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]')
if (!fs.existsSync(PRODUCTS_FILE)) fs.writeFileSync(PRODUCTS_FILE, '[]')
if (!fs.existsSync(ORDERS_FILE)) fs.writeFileSync(ORDERS_FILE, '[]')

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'public/uploads/'),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
    const ext = path.extname(file.originalname)
    cb(null, uniqueSuffix + ext)
  }
})
const upload = multer({ storage })

if (!fs.existsSync(path.join(__dirname, 'public', 'uploads'))) {
  fs.mkdirSync(path.join(__dirname, 'public', 'uploads'))
}

app.get('/', (req, res) => res.redirect('/login'))
app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')))
app.get('/signup', (req, res) => res.sendFile(path.join(__dirname, 'public', 'signup.html')))
app.get('/forgot', (req, res) => res.render('forgot'))

app.post('/forgot', (req, res) => {
  const { email } = req.body
  const users = JSON.parse(fs.readFileSync(USERS_FILE))
  const user = users.find(u => u.email === email)
  if (!user) 
    return res.send('No account found with this email')
  const otp = Math.floor(100000 + Math.random() * 900000).toString()
  user.resetOtp = otp
  user.otpExpires = Date.now() + 5 * 60 * 1000
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2))
  transporter.sendMail({
    from: 'sauravlakhlan54@gmail.com',
    to: email,
    subject: 'ECART Password Reset OTP',
    text: `Your OTP for resetting password is ${otp}`
  })
  res.render('otp-reset', { email })
})

app.post('/reset-password', (req, res) => {
  const { email, otp, password } = req.body
  const users = JSON.parse(fs.readFileSync(USERS_FILE))
  const user = users.find(u => u.email === email)
  if (user && user.resetOtp === otp && Date.now() <= user.otpExpires) {
    user.password = password
    delete user.resetOtp
    delete user.otpExpires
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2))
    res.redirect('/login')
  } else {
    res.send('Invalid or expired OTP')
  }
})

app.get('/products', (req, res) => {
  if (!req.session.user || req.session.user.isAdmin) 
    return res.redirect('/login')
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  res.render('products', { user: req.session.user, products })
})

app.get('/cart', (req, res) => {
  if (!req.session.user) 
    return res.redirect('/login')
  const cart = req.session.user.cart || []
  res.render('cart', { cart })
})

app.get('/order', (req, res) => {
  if (!req.session.user)
     return res.redirect('/login')
  const user = req.session.user
  const cart = user.cart || []
  res.render('order', { user, cart })
})

app.post('/place-order', (req, res) => {
  if (!req.session.user) 
    return res.redirect('/login')
  const user = req.session.user
  const cart = user.cart || []
  if (cart.length === 0)
     return res.send('Your cart is empty. Please add products before placing an order.')
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
  res.render('payment', { total })
})

app.post('/create-order', async (req, res) => {
  try {
    if (!req.session.user) 
      return res.status(401).json({ error: 'Not logged in' })
    const user = req.session.user
    const cart = user.cart || []
    if (cart.length === 0)
       return res.status(400).json({ error: 'Cart empty' })
    const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0)
    const options = { amount: total * 100, currency: "INR", receipt: "receipt_" + Date.now() }
    const order = await razorpay.orders.create(options)
    res.json(order)
  } catch (err) {
    res.status(500).json({ error: "Error creating Razorpay order" })
  }
})

app.get('/my-orders', (req, res) => {
  if (!req.session.user) 
    return res.redirect('/login')
  const orders = JSON.parse(fs.readFileSync(ORDERS_FILE))
  const myOrders = req.session.user.isAdmin ? orders : orders.filter(o => o.username === req.session.user.username)
  res.render('my-orders', { user: req.session.user, orders: myOrders })
})

app.get('/my-orders-data', (req, res) => {
  if (!req.session.user)
     return res.status(401).json([])
  const orders = JSON.parse(fs.readFileSync(ORDERS_FILE))
  const myOrders = req.session.user.isAdmin ? orders : orders.filter(o => o.username === req.session.user.username)
  const mapped = myOrders.map(o => {
    const total = (o.items || []).reduce((s, it) => s + (parseInt(it.price) * parseInt(it.quantity)), 0)
    const coverImage = (o.items && o.items[0] && o.items[0].image) ? o.items[0].image : ''
    return { ...o, total, coverImage }
  })
  res.json(mapped)
})

app.post('/cancel-order', (req, res) => {
  if (!req.session.user) 
    return res.status(401).json({ success: false, message: 'Not logged in' })
  const { orderId } = req.body
  const orders = JSON.parse(fs.readFileSync(ORDERS_FILE))
  const index = orders.findIndex(o => o.orderId === orderId && o.username === req.session.user.username)
  if (index === -1) 
    return res.json({ success: false, message: 'Order not found' })
  if (orders[index].status !== 'Processing') 
    return res.json({ success: false, message: 'Cannot cancel this order' })
  orders.splice(index, 1)
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2))
  res.json({ success: true })
})

app.post('/update-order-status', (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin)
     return res.status(401).json({ success: false })
  const { orderId, status } = req.body
  const orders = JSON.parse(fs.readFileSync(ORDERS_FILE))
  const order = orders.find(o => o.orderId === orderId)
  if (order) {
    order.status = status
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2))
    return res.json({ success: true })
  }
  res.json({ success: false })
})

app.get('/admin-add', (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin)
     return res.redirect('/login')
  res.sendFile(path.join(__dirname, 'public', 'admin-add.html'))
})

app.get('/get-products', (req, res) => {
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  res.json(products)
})

app.post('/signup', (req, res) => {
  const { username, password, email, isAdmin, mobile, address, city, pincode } = req.body
  const users = JSON.parse(fs.readFileSync(USERS_FILE))
  if (users.some(u => u.username === username || u.email === email))
     return res.send('User already exists')
  const otp = Math.floor(100000 + Math.random() * 900000).toString()
  const newUser = { username, password, email, isAdmin: isAdmin === 'on', isVerified: false, registerOtp: otp, otpExpires: Date.now() + 5 * 60 * 1000, cart: [], mobile, address, city, pincode }
  users.push(newUser)
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2))
  transporter.sendMail({ from: 'sauravlakhlan54@gmail.com', to: email, subject: 'ECART Registration OTP', text: `Your OTP is ${otp}` })
  res.render('otp-register', { email })
})

app.post('/verify-signup', (req, res) => {
  const { email, otp } = req.body
  const users = JSON.parse(fs.readFileSync(USERS_FILE))
  const user = users.find(u => u.email === email)
  if (user && user.registerOtp === otp && Date.now() <= user.otpExpires) {
    user.isVerified = true
    delete user.registerOtp
    delete user.otpExpires
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2))
    res.redirect('/login')
  } else {
    res.send('Invalid or expired OTP')
  }
})

app.post('/login', (req, res) => {
  const { username, password } = req.body
  const users = JSON.parse(fs.readFileSync(USERS_FILE))
  const user = users.find(u => u.username === username && u.password === password)
  if (!user) 
    return res.send('Login failed')
  if (!user.isVerified) 
    return res.send('Account not verified')
  req.session.user = user
  res.redirect(user.isAdmin ? '/admin-add' : '/products')
})

app.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'))
})

app.post('/add-product', upload.single('image'), (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin) 
    return res.redirect('/login')
  const { title, description, quantity, price } = req.body
  const image = req.file ? `/uploads/${req.file.filename}` : null
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  products.push({ title, description, quantity: parseInt(quantity), price: parseInt(price), image })
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products, null, 2))
  res.redirect('/admin-add')
})

app.post('/delete-product', (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin) 
    return res.redirect('/login')
  const { index } = req.body
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  if (products[index]) {
    products.splice(index, 1)
    fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products, null, 2))
  }
  res.redirect('/admin-add')
})

app.post('/update-product', upload.single('image'), (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin) 
    return res.redirect('/login')
  const { index, title, description, quantity, price } = req.body
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  if (products[index]) {
    if (req.file) products[index].image = `/uploads/${req.file.filename}`
    products[index].title = title
    products[index].description = description
    products[index].quantity = parseInt(quantity)
    products[index].price = parseInt(price)
    fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products, null, 2))
  }
  res.redirect('/admin-add')
})

function updateUserCartInFile(username, cart) {
  const users = JSON.parse(fs.readFileSync(USERS_FILE))
  const user = users.find(u => u.username === username)
  if (user) {
    user.cart = cart
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2))
  }
}

app.post('/add-to-cart', (req, res) => {
  if (!req.session.user || req.session.user.isAdmin) 
    return res.redirect('/login')
  const index = parseInt(req.body.index)
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  if (isNaN(index) || index < 0 || index >= products.length) 
    return res.redirect('/products')
  const product = products[index]
  if (!req.session.user.cart) req.session.user.cart = []
  const cartItem = req.session.user.cart.find(i => i.title === product.title)
  if (cartItem && cartItem.quantity < parseInt(product.quantity)) cartItem.quantity += 1
  else if (!cartItem && parseInt(product.quantity) > 0) {
    req.session.user.cart.push({ title: product.title, description: product.description, quantity: 1, quantityInStock: parseInt(product.quantity), price: product.price, image: product.image || null })
  }
  updateUserCartInFile(req.session.user.username, req.session.user.cart)
  res.redirect('/cart')
})

app.post('/update-cart', (req, res) => {
  if (!req.session.user)
     return res.redirect('/login')
  const { index, action } = req.body
  const cart = req.session.user.cart || []
  const item = cart[index]
  if (item) {
    if (action === 'increase' && item.quantity < item.quantityInStock) item.quantity += 1
    if (action === 'decrease' && item.quantity > 1) item.quantity -= 1
  }
  updateUserCartInFile(req.session.user.username, cart)
  res.redirect('/cart')
})

app.post('/delete-cart-item', (req, res) => {
  if (!req.session.user)
     return res.redirect('/login')
  const index = parseInt(req.body.index)
  if (!isNaN(index) && req.session.user.cart && req.session.user.cart.length > index) {
    req.session.user.cart.splice(index, 1)
  }
  updateUserCartInFile(req.session.user.username, req.session.user.cart)
  res.redirect('/cart')
})

app.get('/contact', (req, res) => {
  res.render('contact', { phone: '+91-8607194054', email: 'sauravlakhlan54@gmail.com' })
})

app.get('/admin-orders', (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin) 
    return res.redirect('/login')
  res.render('admin-orders', { user: req.session.user })
})

app.get('/all-orders', (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin) 
    return res.status(401).json([])
  const orders = JSON.parse(fs.readFileSync(ORDERS_FILE))
  const mapped = orders.map(o => {
    const total = (o.items || []).reduce((s, it) => s + (parseInt(it.price) * parseInt(it.quantity)), 0)
    const coverImage = (o.items && o.items[0] && o.items[0].image) ? o.items[0].image : ''
    return { ...o, total, coverImage }
  })
  res.json(mapped)
})

app.listen(3000, () => console.log('Server on http://localhost:3000'))
