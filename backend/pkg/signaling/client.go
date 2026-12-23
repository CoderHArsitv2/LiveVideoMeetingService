package signaling

import (
	"time"

	"github.com/gorilla/websocket"
	logger "github.com/sirupsen/logrus"
)

// Timing for keep-alive. Browsers and proxies (e.g. Render's) silently drop idle
// connections, so the server pings every pingPeriod and expects a pong back.
const (
	writeWait      = 10 * time.Second    // max time to write one message
	pongWait       = 60 * time.Second    // if no pong within this, the peer is dead
	pingPeriod     = (pongWait * 9) / 10 // must be shorter than pongWait
	maxMessageSize = 64 * 1024           // SDP is a few KB; 64 KB is plenty
	sendBufferSize = 64                  // queued outgoing messages per client
)

// Client is one browser tab connected over WebSocket.
//
// Gorilla's rule: a connection supports ONE concurrent reader and ONE concurrent
// writer. So each client gets two goroutines:
//   - readPump:  the only goroutine that reads from the socket
//   - writePump: the only goroutine that writes; others hand it messages via `send`
type Client struct {
	ID   string
	Name string

	hub  *Hub
	conn *websocket.Conn
	send chan []byte

	// Both fields below are only touched while holding hub.mu.
	roomID string // set once joined
	closed bool   // true once `send` is closed; nothing may be queued after that
}

// NewClient wraps an upgraded WebSocket connection.
func NewClient(id string, hub *Hub, conn *websocket.Conn) *Client {
	return &Client{
		ID:   id,
		hub:  hub,
		conn: conn,
		send: make(chan []byte, sendBufferSize),
	}
}

// Run starts both pumps and blocks until the connection ends.
func (c *Client) Run() {
	go c.writePump()
	c.readPump()
}

// enqueue queues a message without blocking. If the client is too slow and
// its buffer is full, we drop the connection rather than stall the whole room.
// Must be called with hub.mu held (so it can't race with closeSend).
func (c *Client) enqueue(msg []byte) {
	if c.closed {
		return // sending on a closed channel would panic
	}
	select {
	case c.send <- msg:
	default:
		logger.WithField("peer", c.ID).Warn("send buffer full, dropping slow client")
		c.closeSend()
	}
}

// closeSend closes the outgoing queue exactly once; writePump then closes the socket.
// Must be called with hub.mu held.
func (c *Client) closeSend() {
	if !c.closed {
		c.closed = true
		close(c.send)
	}
}

func (c *Client) readPump() {
	defer func() {
		c.hub.Disconnect(c) // leave room, notify others
		c.conn.Close()
	}()

	c.conn.SetReadLimit(maxMessageSize)
	_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		return c.conn.SetReadDeadline(time.Now().Add(pongWait))
	})

	for {
		_, data, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseNormalClosure) {
				logger.WithError(err).WithField("peer", c.ID).Debug("websocket closed unexpectedly")
			}
			return
		}
		c.hub.HandleMessage(c, data)
	}
}

func (c *Client) writePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case msg, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok { // hub closed our queue
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
