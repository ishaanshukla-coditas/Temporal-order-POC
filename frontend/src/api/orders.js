import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

export const createOrder = (data) => api.post('/orders', data).then(r => r.data)
export const listOrders = () => api.get('/orders').then(r => r.data)
export const getOrder = (id) => api.get(`/orders/${id}`).then(r => r.data)
export const signalOrder = (id, signalName) =>
  api.post(`/orders/${id}/signal`, { signal_name: signalName }).then(r => r.data)
export const getOrderStatus = (id) => api.get(`/orders/${id}/status`).then(r => r.data)
export const getHealth = () => api.get('/health').then(r => r.data)
