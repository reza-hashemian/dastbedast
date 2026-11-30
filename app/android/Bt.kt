package app.dastbedast

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.content.Context
import java.io.Closeable
import java.io.InputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.UUID
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONObject

/**
 * Carries the bytes between the phone's Bluetooth and the core. The core asks over loopback, one line per
 * connection: `<token> list` or `<token> connect <address>`; what comes in over Bluetooth is taken to the
 * core's own door the same way, as `<token> <address>`. The token keeps other apps of the phone out.
 * Lives as long as the process, like the core.
 */
@SuppressLint("MissingPermission") // The activity asks for it before this is started.
object Bt {
  private const val NAME = "DastBeDast"
  @Volatile private var corePort = 0
  @Volatile private var token = ""
  @Volatile private var service: UUID? = null
  private var app: Context? = null
  private var door: ServerSocket? = null
  private var radio: BluetoothServerSocket? = null

  fun adapter(context: Context): BluetoothAdapter? =
    (context.applicationContext.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

  /** Starts both sides and returns the port the core asks at. May be called again at any time. */
  @Synchronized
  fun start(context: Context, port: Int, secret: String, uuid: String): Int {
    app = context.applicationContext
    corePort = port
    token = secret
    service = UUID.fromString(uuid)
    val d = door ?: ServerSocket(0, 16, InetAddress.getByName("127.0.0.1")).also { s ->
      door = s
      thread(name = "dbd-bt-door", isDaemon = true) {
        while (true) {
          val c = try { s.accept() } catch (e: Exception) { break }
          thread(name = "dbd-bt-ask", isDaemon = true) { serve(c) }
        }
      }
    }
    listen()
    return d.localPort
  }

  /** Stops answering over Bluetooth. */
  @Synchronized
  fun stop() {
    close(radio)
    radio = null
  }

  /** Registers the service with the phone's Bluetooth, and again whenever the radio comes back after being off. */
  private fun listen() {
    close(radio)
    val first = open()
    radio = first
    thread(name = "dbd-bt-listen", isDaemon = true) {
      var s: BluetoothServerSocket = first
      while (true) {
        val b = try { s.accept() } catch (e: Exception) { null }
        if (b != null) {
          thread(name = "dbd-bt-in", isDaemon = true) { arrived(b) }
          continue
        }
        Thread.sleep(5000)
        synchronized(this) {
          // Stopped, or started anew, in the meantime: this loop is not the one in charge.
          if (radio !== s) return@thread
          try {
            if (adapter(app!!)?.isEnabled == true) {
              close(s)
              s = open()
              radio = s
            }
          } catch (e: Exception) {
          }
        }
      }
    }
  }

  private fun open(): BluetoothServerSocket = adapter(app!!)!!.listenUsingRfcommWithServiceRecord(NAME, service)

  private fun arrived(b: BluetoothSocket) {
    try {
      val c = Socket(InetAddress.getByName("127.0.0.1"), corePort)
      c.tcpNoDelay = true
      c.getOutputStream().write("$token ${b.remoteDevice.address}\n".toByteArray())
      join(b, c)
    } catch (e: Exception) {
      close(b)
    }
  }

  private fun serve(c: Socket) {
    try {
      c.tcpNoDelay = true
      c.soTimeout = 10_000
      val line = readLine(c.getInputStream()).split(' ')
      if (line.size < 2 || line[0] != token) return close(c)
      c.soTimeout = 0
      val out = c.getOutputStream()
      val radio = adapter(app!!)
      if (radio == null || !radio.isEnabled) return answer(c, "err off")
      if (line[1] == "list") {
        val all = JSONArray()
        for (d in radio.bondedDevices) all.put(JSONObject().put("mac", d.address).put("name", d.name ?: d.address))
        return answer(c, "ok $all")
      }
      if (line[1] != "connect" || line.size < 3) return close(c)
      val b = radio.getRemoteDevice(line[2]).createRfcommSocketToServiceRecord(service)
      try {
        b.connect()
      } catch (e: Exception) {
        close(b)
        throw e
      }
      out.write("ok\n".toByteArray())
      join(b, c)
    } catch (e: SecurityException) {
      answer(c, "err denied")
    } catch (e: Exception) {
      answer(c, "err failed")
    }
  }

  private fun answer(c: Socket, line: String) {
    try {
      c.getOutputStream().write((line + "\n").toByteArray())
    } catch (e: Exception) {
    }
    close(c)
  }

  private fun readLine(i: InputStream): String {
    val line = StringBuilder()
    while (line.length < 256) {
      val b = i.read()
      if (b < 0) break
      if (b == '\n'.code) return line.toString()
      line.append(b.toChar())
    }
    throw java.io.IOException("no line")
  }

  /** Passes bytes both ways until either side ends. */
  private fun join(b: BluetoothSocket, c: Socket) {
    thread(name = "dbd-bt-out", isDaemon = true) {
      copy(c.getInputStream(), b.outputStream)
      close(c)
      close(b)
    }
    copy(b.inputStream, c.getOutputStream())
    close(c)
    close(b)
  }

  private fun copy(from: InputStream, to: OutputStream) {
    val buf = ByteArray(16 * 1024)
    try {
      while (true) {
        val n = from.read(buf)
        if (n < 0) break
        to.write(buf, 0, n)
        to.flush()
      }
    } catch (e: Exception) {
    }
  }

  private fun close(c: Closeable?) {
    try {
      c?.close()
    } catch (e: Exception) {
    }
  }
}
