// The web and desktop pets use the same two embedded assets, with no network access.
package main

import (
	"bytes"
	"encoding/base64"
	"github.com/hajimehoshi/ebiten/v2"
	"github.com/hajimehoshi/ebiten/v2/audio"
	"github.com/hajimehoshi/ebiten/v2/audio/mp3"
	"github.com/hajimehoshi/ebiten/v2/inpututil"
	"github.com/hajimehoshi/ebiten/v2/vector"
	"golang.org/x/image/webp"
	"image"
	"image/color"
	"log"
	"math"
	"os"
)

const size = 224

// The build overlay populates these from the web assets at compile time.
var art, tune string
var lamps [][2]float32

type pet struct {
	sprite            *ebiten.Image
	song              *audio.Player
	tick              int
	grabbed, dragging bool
	startX, startY    int
	snow              float64
}

func (p *pet) toggle() {
	if p.song.IsPlaying() {
		p.song.Pause()
		return
	}
	if err := p.song.Rewind(); err == nil {
		p.song.Play()
	}
}
func (p *pet) Update() error {
	p.tick++
	p.snow += .003
	if p.song.IsPlaying() {
		p.snow += .009
	}
	if inpututil.IsKeyJustPressed(ebiten.KeyEscape) || inpututil.IsMouseButtonJustPressed(ebiten.MouseButtonRight) {
		return ebiten.Termination
	}
	if inpututil.IsKeyJustPressed(ebiten.KeySpace) {
		p.toggle()
	}
	x, y := ebiten.CursorPosition()
	if inpututil.IsMouseButtonJustPressed(ebiten.MouseButtonLeft) {
		if x > size-27 && y < 27 {
			return ebiten.Termination
		}
		p.grabbed = true
		p.dragging = false
		p.startX = x
		p.startY = y
	}
	if p.grabbed && ebiten.IsMouseButtonPressed(ebiten.MouseButtonLeft) {
		dx, dy := x-p.startX, y-p.startY
		if p.dragging || dx*dx+dy*dy > 16 {
			p.dragging = true
			wx, wy := ebiten.WindowPosition()
			ebiten.SetWindowPosition(wx+dx, wy+dy)
		}
	} else if p.grabbed {
		if !p.dragging && inpututil.IsMouseButtonJustReleased(ebiten.MouseButtonLeft) {
			p.toggle()
		}
		p.grabbed = false
	}
	return nil
}
func (p *pet) Draw(dst *ebiten.Image) {
	opt := &ebiten.DrawImageOptions{Filter: ebiten.FilterLinear}
	scale := float64(size) / float64(p.sprite.Bounds().Dx())
	opt.GeoM.Scale(scale, scale)
	dst.DrawImage(p.sprite, opt)
	t := float64(p.tick) / 30
	for i := 0; i < 38; i++ {
		n := float64(i)
		x := 110 + 68*math.Sin(n*37.2) + 5*math.Sin(t+n)
		y := 6 + 122*math.Mod(n*.579+p.snow*(1+.4*math.Cos(n)), 1)
		if math.Hypot(x-110, y-80) < 74 {
			vector.FillCircle(dst, float32(x), float32(y), float32(.7+.42*math.Cos(n)), color.NRGBA{255, 252, 231, 189}, true)
		}
	}
	if p.song.IsPlaying() {
		t *= 2.8
	}
	for i, l := range lamps {
		x, y := l[0]*size/100, l[1]*size/100
		a := .5 + .5*math.Sin(t*2+float64(i)*1.6)
		if i == 0 {
			vector.FillCircle(dst, x, y, 10, color.NRGBA{255, 175, 53, uint8(110 * a)}, true)
			if p.song.IsPlaying() {
				r := float32(5 + 12*a)
				c := color.NRGBA{255, 249, 212, uint8(245 * a)}
				vector.StrokeLine(dst, x-r, y, x+r, y, 1.4, c, true)
				vector.StrokeLine(dst, x, y-r, x, y+r, 1.4, c, true)
			}
		}
		vector.FillCircle(dst, x, y, 5, color.NRGBA{255, 193, 45, uint8(95 * a)}, true)
		vector.FillCircle(dst, x, y, 2, color.NRGBA{255, 249, 191, uint8(245 * a)}, true)
	}
	x, y := ebiten.CursorPosition()
	if x >= 0 && x < size && y >= 0 && y < size {
		vector.FillCircle(dst, size-13, 13, 11, color.NRGBA{5, 25, 44, 215}, true)
		for _, d := range []float32{-4, 4} {
			vector.StrokeLine(dst, size-17, 13+d, size-9, 13-d, 1.3, color.White, true)
		}
	}
}
func (*pet) Layout(w, h int) (int, int) { return size, size }
func main() {
	data, err := base64.StdEncoding.DecodeString(art)
	if err != nil {
		log.Fatal(err)
	}
	picture, err := webp.Decode(bytes.NewReader(data))
	if err != nil {
		log.Fatal(err)
	}
	music, err := base64.StdEncoding.DecodeString(tune)
	if err != nil {
		log.Fatal(err)
	}
	track, err := mp3.DecodeWithSampleRate(44100, bytes.NewReader(music))
	if err != nil {
		log.Fatal(err)
	}
	if len(os.Args) > 1 && os.Args[1] == "--check" {
		if picture.Bounds().Dx() != 640 || len(lamps) < 2 || track.Length() < 44100*4*20 {
			os.Exit(2)
		}
		return
	}
	ctx := audio.NewContext(44100)
	player, err := ctx.NewPlayer(track)
	if err != nil {
		log.Fatal(err)
	}
	defer player.Close()
	ebiten.SetWindowIcon([]image.Image{picture})
	ebiten.SetWindowSize(size, size)
	ebiten.SetWindowDecorated(false)
	ebiten.SetWindowFloating(true)
	ebiten.SetWindowTitle("EconMind | Midnight Music Box")
	ebiten.SetRunnableOnUnfocused(true)
	ebiten.SetTPS(30)
	game := &pet{sprite: ebiten.NewImageFromImage(picture), song: player}
	if err := ebiten.RunGameWithOptions(game, &ebiten.RunGameOptions{ScreenTransparent: true}); err != nil {
		log.Fatal(err)
	}
}
