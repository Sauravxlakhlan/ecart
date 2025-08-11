const express = require('express')
const session = require('express-session')
const fs = require('fs')
const path = require('path')
const bodyParser = require('body-parser')
const nodemailer = require('nodemailer')
const app = express()

app.use(bodyParser.urlencoded({ extended: false }))
app.use(express.static('public'))     
app.set('view engine', 'ejs')
app.use(session(
  { secret: 'simple-key',
     resave: false, 
     saveUninitialized: true 
    }))

const USERS_FILE = path.join(__dirname, 'data', 'users.json')
const PRODUCTS_FILE = path.join(__dirname, 'data', 'products.json')

if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]')
if (!fs.existsSync(PRODUCTS_FILE)) fs.writeFileSync(PRODUCTS_FILE, '[]')

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'sauravlakhlan54@gmail.com',
    pass: 'kwjf jmjk opia xycw'
  }
})

app.get('/', (req, res) => res.redirect('/login'))
app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')))
app.get('/signup', (req, res) => res.sendFile(path.join(__dirname, 'public', 'signup.html')))
app.get('/forgot', (req, res) => res.render('forgot'))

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
  const newUser = {
    username,
    password,
    email,
    isAdmin: isAdmin === 'on',
    isVerified: false,
    registerOtp: otp,
    otpExpires: Date.now() + 5 * 60 * 1000,
    cart: [],
    mobile,
    address,
    city,
    pincode
  }
  users.push(newUser)
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2))
  transporter.sendMail({ to: email, subject: 'Signup OTP', text: `Your signup OTP is ${otp}` })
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
  if (!user) return res.send('Login failed')
  if (!user.isVerified) return res.send('Account not verified')
  req.session.user = { ...user }
  res.redirect(user.isAdmin ? '/admin-add' : '/products')
})

app.post('/forgot', (req, res) => {
  const { email } = req.body
  const users = JSON.parse(fs.readFileSync(USERS_FILE))
  const user = users.find(u => u.email === email)
  if (!user) return res.send('Email not found')
  const otp = Math.floor(100000 + Math.random() * 900000).toString()
  user.resetOtp = otp
  user.otpExpires = Date.now() + 5 * 60 * 1000
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2))
  transporter.sendMail({ to: email, subject: 'Reset OTP', text: `Your reset OTP is ${otp}` })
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

app.post('/add-product', (req, res) => {
  if (!req.session.user || !req.session.user.isAdmin) return res.redirect('/login')
  const { title, description, quantity, price } = req.body
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  products.push({ title, description, quantity: parseInt(quantity), price: parseInt(price) })
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products, null, 2))
  res.redirect('/admin-add')
})

app.post('/delete-product', (req, res) => {
  const { index } = req.body
  const products = JSON.parxse(fs.readFileSync(PRODUCTS_FILE))
  products.splice(index, 1)
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products, null, 2))
  res.redirect('/admin-add')
})

app.post('/update-product', (req, res) => {
  const { index, title, description, quantity, price } = req.body
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  if (products[index]) products[index] = { title, description, quantity: parseInt(quantity), price: parseInt(price) }
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(products, null, 2))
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
  if (!req.session.user || req.session.user.isAdmin) return res.redirect('/login')
  const index = parseInt(req.body.index)
  const products = JSON.parse(fs.readFileSync(PRODUCTS_FILE))
  if (isNaN(index) || index < 0 || index >= products.length) return res.redirect('/products')
  const product = products[index]
  if (!req.session.user.cart) req.session.user.cart = []
  const cartItem = req.session.user.cart.find(i => i.title === product.title)
  if (cartItem && cartItem.quantity < parseInt(product.quantity)) cartItem.quantity += 1
  else if (!cartItem && parseInt(product.quantity) > 0)
    req.session.user.cart.push({
      title: product.title,
      description: product.description,
      quantity: 1,
      quantityInStock: parseInt(product.quantity),
      price: product.price
    })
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
  if (!req.session.user) return res.redirect('/login')
  const index = parseInt(req.body.index)
  if (!isNaN(index) && req.session.user.cart && req.session.user.cart.length > index) {
    req.session.user.cart.splice(index, 1)
  }
  updateUserCartInFile(req.session.user.username, req.session.user.cart)
  res.redirect('/cart')
})

app.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'))
})

app.listen(3000, () => console.log('Server on http://localhost:3000'))
