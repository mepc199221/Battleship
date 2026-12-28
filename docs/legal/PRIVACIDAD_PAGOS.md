BORRADOR — requiere revisión de un abogado antes de activar cobros reales

# Privacidad de los pagos
Versión: 2026-12-28-borrador.

1. Qué guardamos. De cada recarga: el paquete, las Anclas, el importe en USD (y en bolívares con la tasa usada, si pagaste en VES), el estado del pedido, las fechas, la referencia del pago en la pasarela y, en bolívares, el número de referencia bancaria y la fecha que nos enviaste. De los Términos: solo la versión y la fecha de aceptación.
2. Qué NO guardamos. Datos de tarjeta o de cuenta de PayPal, tu edad, tu correo ni tu nombre. El correo con el que pagues se lo das a la pasarela, que te envía su recibo.
3. Cómo lo protegemos. Los datos de cada pedido se guardan cifrados con una clave distinta por usuario (AES-256-GCM); la base de datos solo ve el estado y las fechas. Las referencias se guardan como índices cifrados que sirven para evitar duplicados sin guardar el número. Las claves de las pasarelas están únicamente en el servidor. Nuestros registros técnicos no incluyen tu identificador, saldos, importes ni referencias.
4. Quién más interviene. Stripe y PayPal procesan tus pagos con tarjeta, Google Pay o PayPal y tienen sus propias políticas de privacidad. Para bolívares, tu banco y el nuestro ven la transferencia o el pago móvil. El proveedor de la tasa de cambio solo recibe una consulta de la tasa, sin datos tuyos.
5. Quién ve los pedidos por verificar. Quien administra el servicio ve, para confirmar un pago en bolívares, el número de referencia, la fecha, el monto cotizado y un código de pedido, sin tu identificador.
6. Cuánto tiempo. Conservamos los pedidos mientras exista tu cuenta y el tiempo que exijan las normas contables y fiscales. Al borrar tu cuenta se borran tus pedidos, sin perjuicio de lo que la ley obligue a conservar. [PENDIENTE DE ABOGADO: plazos y bases legales por país.]
7. Tus derechos. Puedes pedir acceso, rectificación o supresión de tus datos según la ley de tu país. [PENDIENTE: contacto del responsable.]
